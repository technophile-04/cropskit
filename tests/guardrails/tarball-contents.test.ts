import { execFile } from "node:child_process";
import { globSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";

const run = promisify(execFile);
const repo = resolve(import.meta.dirname, "../..");

type Manifest = { name: string; private?: boolean; files?: string[] };
const published = globSync("packages/*/package.json", { cwd: repo }).flatMap((path) => {
  const manifest: Manifest = JSON.parse(readFileSync(resolve(repo, path), "utf8"));
  return manifest.private === true ? [] : { ...manifest, directory: resolve(repo, dirname(path)) };
});

/** npm packs these whatever `files` says. */
const ALWAYS = ["package.json", "LICENSE", "README.md"];
const MAX_GUIDE_BYTES = 8 * 1024;
const FILE_AND_LINE = /[\w/-]+\.(?:tsx?|m?js|json|css|md):\d+/g;

/** What is wrong with what a package ships, given its paths and the text of its guide. */
function findProblems(files: string[], packed: string[], guide: string): string[] {
  const shipped = new Set(packed.map((path) => path.split("/")[0] ?? ""));
  const expected = new Set([...files, ...ALWAYS]);
  return [
    ...(packed.includes("AGENTS.md") ? [] : ["ships no AGENTS.md"]),
    ...(Buffer.byteLength(guide) > MAX_GUIDE_BYTES ? ["AGENTS.md is over 8 KiB"] : []),
    ...(guide.match(FILE_AND_LINE) ?? []).map((ref) => `AGENTS.md names a line: ${ref}`),
    ...[...shipped]
      .filter((name) => !expected.has(name))
      .map((name) => `ships ${name}, not in files`),
    // `pnpm test` runs without a build. `check-pack.ts` proves that `dist` is there and complete.
    ...files
      .filter((name) => name !== "dist" && !shipped.has(name))
      .map((name) => `lists ${name} in files, but does not ship it`),
  ];
}

describe("what npm gets", () => {
  let scratch = "";
  beforeAll(async () => {
    scratch = await mkdtemp(join(tmpdir(), "cropskit-contents-"));
  });
  afterAll(() => rm(scratch, { recursive: true, force: true }));

  test.concurrent.each(published)(
    "$name ships its guide, and only what `files` lists",
    async ({ name, directory, files = [] }) => {
      const tarball = join(scratch, `${name.replace("/", "-")}.tgz`);
      await run("pnpm", ["pack", "--out", tarball], { cwd: directory });
      const [{ stdout: list }, { stdout: guide }] = await Promise.all([
        run("tar", ["-tzf", tarball]),
        // An absent guide is a finding below, not a crash of `tar` here.
        run("tar", ["-xzOf", tarball, "package/AGENTS.md"]).catch(() => ({ stdout: "" })),
      ]);
      const packed = list
        .trim()
        .split("\n")
        .map((path) => path.replace(/^package\//, ""));
      expect(findProblems(files, packed, guide)).toEqual([]);
    },
  );

  test("covers every package of the workspace", () => {
    expect(published.length).toBeGreaterThanOrEqual(13);
  });

  test("notices each way to get it wrong", () => {
    const guide = `see src/index.ts:12${" ".repeat(MAX_GUIDE_BYTES)}`;
    expect(findProblems(["docs"], ["package.json", "src/index.ts"], guide)).toEqual([
      "ships no AGENTS.md",
      "AGENTS.md is over 8 KiB",
      "AGENTS.md names a line: src/index.ts:12",
      "ships src, not in files",
      "lists docs in files, but does not ship it",
    ]);
  });
});

import { execFile } from "node:child_process";
import { globSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";

const run = promisify(execFile);
const repo = resolve(import.meta.dirname, "../..");

type Manifest = {
  name: string;
  version?: string;
  description?: string;
  private?: boolean;
  license?: string;
  keywords?: string[];
  publishConfig?: { access?: string };
  files?: string[];
  repository?: { type?: string; url?: string; directory?: string };
  homepage?: string;
  bugs?: string;
};
const published = globSync("packages/*/package.json", { cwd: repo }).flatMap((path) => {
  const manifest: Manifest = JSON.parse(readFileSync(resolve(repo, path), "utf8"));
  return manifest.private === true ? [] : { ...manifest, directory: resolve(repo, dirname(path)) };
});

/** npm packs these whatever `files` says. */
const ALWAYS = ["package.json", "LICENSE", "README.md"];
const MAX_GUIDE_BYTES = 8 * 1024;
const FILE_AND_LINE = /[\w/-]+\.(?:tsx?|m?js|json|css|md):\d+/g;

const LICENSE = readFileSync(resolve(repo, "LICENSE"), "utf8");

/** The text of the files in a package that have a rule about what they say. */
type Texts = { guide: string; license: string };

/** What is wrong with what a package ships, given its paths and what some of its files say. */
function findProblems(files: string[], packed: string[], { guide, license }: Texts): string[] {
  const shipped = new Set(packed.map((path) => path.split("/")[0] ?? ""));
  const expected = new Set([...files, ...ALWAYS]);
  return [
    ...(packed.includes("AGENTS.md") ? [] : ["ships no AGENTS.md"]),
    ...(packed.includes("README.md") ? [] : ["ships no README.md"]),
    ...(license === LICENSE ? [] : ["its LICENSE is not the one of the repo"]),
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
      // An absent file is a finding below, not a crash of `tar` here.
      const read = (file: string): Promise<{ stdout: string }> =>
        run("tar", ["-xzOf", tarball, `package/${file}`]).catch(() => ({ stdout: "" }));
      const [{ stdout: list }, { stdout: guide }, { stdout: license }] = await Promise.all([
        run("tar", ["-tzf", tarball]),
        read("AGENTS.md"),
        read("LICENSE"),
      ]);
      const packed = list
        .trim()
        .split("\n")
        .map((path) => path.replace(/^package\//, ""));
      expect(findProblems(files, packed, { guide, license })).toEqual([]);
    },
  );

  test("covers every package of the workspace", () => {
    expect(published.length).toBeGreaterThanOrEqual(13);
  });

  test("notices each way to get it wrong", () => {
    const guide = `see src/index.ts:12${" ".repeat(MAX_GUIDE_BYTES)}`;
    const texts = { guide, license: LICENSE.replace("MIT", "ISC") };
    expect(findProblems(["docs"], ["package.json", "src/index.ts"], texts)).toEqual([
      "ships no AGENTS.md",
      "ships no README.md",
      "its LICENSE is not the one of the repo",
      "AGENTS.md is over 8 KiB",
      "AGENTS.md names a line: src/index.ts:12",
      "ships src, not in files",
      "lists docs in files, but does not ship it",
    ]);
  });
});

describe("what the npm page of a package says", () => {
  test.each(published)("$name leads back to its source", (manifest) => {
    expect(manifest).toMatchObject({
      // npm refuses the provenance of a package whose `url` is another repo than the one that built it.
      repository: {
        type: "git",
        url: "https://github.com/technophile-04/cropskit.git",
        directory: relative(repo, manifest.directory),
      },
      homepage: "https://cropskit.vercel.app",
      bugs: "https://github.com/technophile-04/cropskit/issues",
      license: "MIT",
      // npm would make a scoped package private otherwise, and refuse it.
      publishConfig: { access: "public" },
    });
    expect(manifest.keywords?.length).toBeGreaterThan(0);
  });

  test.each(published)("$name has a README that says what it is", (manifest) => {
    const readme = readFileSync(join(manifest.directory, "README.md"), "utf8");
    expect(readme.split("\n").slice(0, 3)).toEqual([
      `# ${manifest.name}`,
      "",
      manifest.description,
    ]);
  });

  test("every package has the same version, and one that can be released", () => {
    const versions = [...new Set(published.map(({ version }) => version))];
    expect(versions).toEqual([expect.stringMatching(/^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/)]);
    expect(versions).not.toEqual(["0.0.0"]);
  });
});

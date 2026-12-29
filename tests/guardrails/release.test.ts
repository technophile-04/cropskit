import { spawnSync } from "node:child_process";
import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vite-plus/test";
import { scratchDir } from "./scratch.ts";

const repo = resolve(import.meta.dirname, "../..");
const script = resolve(repo, "scripts/check-release.ts");

const CHANGELOG = `# Changelog

## 0.2.0

- Greets twice.

### Fixed

- Greets on time.

## 0.1.0

- Greets.
`;

/** Checks a tag in a repo whose packages have these versions. */
function checkRelease(
  tag: string,
  versions: Record<string, string>,
  changelog = CHANGELOG,
): { ok: boolean; notes: string; problems: string } {
  const manifests = Object.entries(versions).map(([name, version]) => [
    `packages/${name}/package.json`,
    JSON.stringify({ name: `@cropskit/${name}`, version }),
  ]);
  const cwd = scratchDir({ ...Object.fromEntries(manifests), "CHANGELOG.md": changelog });
  const run = spawnSync(process.execPath, [script, tag], { cwd, encoding: "utf8" });
  return { ok: run.status === 0, notes: run.stdout, problems: run.stderr };
}

test("prints the notes of the release that a tag names", () => {
  expect(checkRelease("v0.2.0", { core: "0.2.0", react: "0.2.0" })).toEqual({
    ok: true,
    notes: "- Greets twice.\n\n### Fixed\n\n- Greets on time.\n",
    problems: "",
  });
  expect(checkRelease("v0.1.0", { core: "0.1.0" }).notes).toBe("- Greets.\n");
});

test.each<[string, Parameters<typeof checkRelease>, string]>([
  [
    "a package with another version",
    ["v0.2.0", { core: "0.2.0", react: "0.1.0" }],
    "@cropskit/react is 0.1.0, and v0.2.0 needs 0.2.0",
  ],
  ["a repo without packages", ["v0.2.0", {}], "found no packages"],
  [
    "a release that the changelog leaves out",
    ["v0.3.0", { core: "0.3.0" }],
    'CHANGELOG.md has no notes under "## 0.3.0"',
  ],
  [
    "a release with a heading and no notes",
    ["v0.2.0", { core: "0.2.0" }, "## 0.2.0\n\n## 0.1.0\n\n- Greets.\n"],
    'CHANGELOG.md has no notes under "## 0.2.0"',
  ],
  // The workflow publishes to `latest`, so everyone would get it.
  ["a prerelease", ["v0.2.0-beta.1", { core: "0.2.0-beta.1" }], "is not a tag such as v1.2.3"],
  ["a tag without a v", ["0.2.0", { core: "0.2.0" }], "is not a tag such as v1.2.3"],
])("rejects %s", (_, args, problem) => {
  const { ok, notes, problems } = checkRelease(...args);
  expect(problems).toContain(problem);
  expect(notes).toBe("");
  expect(ok).toBe(false);
});

test("the changelog has notes for the version that the packages have", () => {
  const { version }: { version: string } = JSON.parse(
    readFileSync(resolve(repo, "packages/core/package.json"), "utf8"),
  );
  const run = spawnSync(process.execPath, [script, `v${version}`], { cwd: repo, encoding: "utf8" });
  expect(run.stderr).toBe("");
  expect(run.status).toBe(0);
});

test("every workflow pins an action to the same commit", () => {
  const uses = globSync(".github/workflows/*.yml", { cwd: repo }).flatMap((file) =>
    [...readFileSync(resolve(repo, file), "utf8").matchAll(/uses: (\S+)@(.+)/g)].map(
      ([, action = "", version = ""]) => ({ file, action, version }),
    ),
  );
  expect(uses.map(({ file }) => file)).toContain(".github/workflows/release.yml");
  expect(uses.filter(({ version }) => !/^[\da-f]{40} # v\d/.test(version))).toEqual([]);
  const pins = new Set(uses.map(({ action, version }) => `${action}@${version}`));
  expect(pins.size).toBe(new Set(uses.map(({ action }) => action)).size);
});

import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { expect, test } from "vite-plus/test";
import { scratchDir } from "./scratch.ts";

const script = resolve(import.meta.dirname, "../../scripts/check-size.ts");

/** A module that stays close to `bytes` after gzip, because random data does not compress. */
const moduleOf = (bytes: number): string =>
  `export const x = "${randomBytes(bytes).toString("base64")}";`;

/** Runs the size budget over built packages, given as `{ core: { "index.js": source } }`. */
function checkSize(dist: Record<string, Record<string, string>>): { ok: boolean; output: string } {
  const files: Record<string, string> = {};
  for (const [name, built] of Object.entries({ core: {}, react: {}, ui: {}, ...dist })) {
    const sources: Record<string, string> = { "index.js": "export {};", ...built };
    const exports: Record<string, { default: string }> = {};
    for (const [file, source] of Object.entries(sources)) {
      files[`packages/${name}/dist/${file}`] = source;
      exports[`./${file}`] = { default: `./dist/${file}` };
    }
    files[`packages/${name}/package.json`] = JSON.stringify({ publishConfig: { exports } });
  }
  const run = spawnSync(process.execPath, [script, scratchDir(files)], { encoding: "utf8" });
  return { ok: run.status === 0, output: run.stdout + run.stderr };
}

test("passes when every budgeted package is under its limit", () => {
  const { ok, output } = checkSize({ core: { "index.js": moduleOf(4_000) } });
  expect(output).toMatch(/✓ @cropskit\/core 4\.\d+ kB/);
  expect(ok).toBe(true);
});

test.each([
  ["core", 5_500],
  ["react", 4_500],
  ["ui", 10_500],
])("fails when %s goes over its budget", (name, bytes) => {
  const { ok, output } = checkSize({ [name]: { "index.js": moduleOf(bytes) } });
  expect(output).toContain(`✗ @cropskit/${name}`);
  expect(ok).toBe(false);
});

test("counts every entry point towards the budget", () => {
  const { ok, output } = checkSize({
    core: { "index.js": moduleOf(3_000), "config.js": moduleOf(3_000) },
  });
  expect(output).toMatch(/✗ @cropskit\/core 6\.\d+ kB/);
  expect(ok).toBe(false);
});

test("leaves peers and sibling packages out of the count", () => {
  const { ok, output } = checkSize({
    react: {
      "index.js":
        'export { useConnection } from "wagmi"; export { VERSION } from "@cropskit/core";',
    },
  });
  expect(output).toMatch(/✓ @cropskit\/react 0\.\d+ kB/);
  expect(ok).toBe(true);
});

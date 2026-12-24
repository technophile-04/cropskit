import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vite-plus/test";
import { scratchDir } from "./scratch.ts";

const repo = resolve(import.meta.dirname, "../..");
const script = resolve(repo, "scripts/check-pack.ts");

/** Packs and checks a repo with one package that ships `dist` under the given export map. */
function checkPack(
  exports: Record<string, unknown>,
  dist: Record<string, string>,
): { ok: boolean; output: string } {
  const files: Record<string, string> = {
    // Carries the pinned `packageManager`, so the scratch repo packs with the same pnpm.
    "package.json": readFileSync(resolve(repo, "package.json"), "utf8"),
    "packages/core/package.json": JSON.stringify({
      name: "@cropskit/core",
      version: "0.0.0",
      license: "MIT",
      type: "module",
      files: ["dist"],
      exports: { ".": "./src/index.ts" },
      publishConfig: { exports },
    }),
  };
  for (const [file, source] of Object.entries(dist)) files[`packages/core/dist/${file}`] = source;
  const run = spawnSync(process.execPath, [script, scratchDir(files)], { encoding: "utf8" });
  return { ok: run.status === 0, output: run.stdout + run.stderr };
}

const entry = { ".": { types: "./dist/index.d.ts", default: "./dist/index.js" } };

test("accepts a well-formed ESM package", () => {
  const { ok, output } = checkPack(entry, {
    "index.js": "export const x = 1;",
    "index.d.ts": "export declare const x: number;",
  });
  expect(output).toContain("✓ @cropskit/core");
  expect(ok).toBe(true);
});

test("rejects an export that is missing from the tarball", () => {
  const { ok, output } = checkPack(entry, { "index.d.ts": "export declare const x: number;" });
  expect(output).toContain("✗ @cropskit/core (publint)");
  expect(ok).toBe(false);
});

test("rejects declarations that break under nodenext resolution", () => {
  const { ok, output } = checkPack(entry, {
    "index.js": "export const x = 1;",
    "index.d.ts": 'export { x } from "./x";',
    "x.d.ts": "export declare const x: number;",
  });
  expect(output).toContain("✗ @cropskit/core (attw)");
  expect(ok).toBe(false);
});

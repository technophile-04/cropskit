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
  for (const [name, built] of Object.entries({
    core: {},
    react: {},
    ui: {},
    walletconnect: {},
    privy: {},
    dynamic: {},
    thirdweb: {},
    para: {},
    safe: {},
    "base-account": {},
    ...dist,
  })) {
    const sources: Record<string, string> = { "index.js": "export {};", ...built };
    const exports: Record<string, { default: string }> = {};
    for (const [file, source] of Object.entries(sources)) {
      files[`packages/${name}/dist/${file}`] = source;
      const subpath = file === "index.js" ? "." : `./${file.replace(".js", "")}`;
      exports[subpath] = { default: `./dist/${file}` };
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

test("gives each entry point a budget of its own", () => {
  const { ok, output } = checkSize({
    core: { "index.js": moduleOf(4_000), "config.js": moduleOf(2_000) },
  });
  expect(output).toMatch(/✓ @cropskit\/core 4\.\d+ kB gzip \(budget 5 kB\)/);
  expect(output).toMatch(/✓ @cropskit\/core\/config 2\.\d+ kB gzip \(budget 3 kB\)/);
  expect(ok).toBe(true);
});

test("fails when a subpath goes over its budget, whatever the main entry weighs", () => {
  const { ok, output } = checkSize({ react: { "config.js": moduleOf(3_500) } });
  expect(output).toContain("✓ @cropskit/react 0.");
  expect(output).toContain("✗ @cropskit/react/config 3.");
  expect(ok).toBe(false);
});

test("gives an entry point its own limit where one is set", () => {
  const { ok, output } = checkSize({ core: { "pairing.js": moduleOf(3_500) } });
  expect(output).toMatch(/✓ @cropskit\/core\/pairing 3\.\d+ kB gzip \(budget 4 kB\)/);
  expect(ok).toBe(true);
  expect(checkSize({ core: { "pairing.js": moduleOf(4_500) } }).ok).toBe(false);
});

test("lets the whole catalog weigh more, because apps import single wallets from it", () => {
  const { ok, output } = checkSize({ walletconnect: { "catalog.js": moduleOf(8_000) } });
  expect(output).toMatch(/✓ @cropskit\/walletconnect\/catalog 8\.\d+ kB gzip \(budget 10 kB\)/);
  expect(ok).toBe(true);
  expect(checkSize({ walletconnect: { "catalog.js": moduleOf(10_500) } }).ok).toBe(false);
  expect(checkSize({ walletconnect: { "index.js": moduleOf(3_500) } }).ok).toBe(false);
});

test("counts code that entry points share towards each of them", () => {
  const { output } = checkSize({
    core: {
      "index.js": 'export * from "./config.js";',
      "config.js": moduleOf(2_000),
    },
  });
  expect(output).toMatch(/@cropskit\/core 2\.\d+ kB/);
  expect(output).toMatch(/@cropskit\/core\/config 2\.\d+ kB/);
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

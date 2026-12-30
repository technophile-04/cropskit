import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vite-plus/test";
import { BUDGETS_KB } from "../../scripts/check-size.ts";
import { scratchDir } from "./scratch.ts";

const script = resolve(import.meta.dirname, "../../scripts/check-size.ts");

/** A module that stays close to `bytes` after gzip, because random data does not compress. */
const moduleOf = (bytes: number): string =>
  `export const x = "${randomBytes(bytes).toString("base64")}";`;

/** Runs the size budget over built packages, given as `{ core: { "index.js": source } }`. */
function checkSize(
  dist: Record<string, Record<string, string>>,
  manifest: { private?: boolean; publishConfig?: object } = {},
): { ok: boolean; output: string } {
  const files: Record<string, string> = {};
  for (const [name, built] of Object.entries(dist)) {
    const sources: Record<string, string> = { "index.js": "export {};", ...built };
    const exports: Record<string, { default: string }> = {};
    for (const [file, source] of Object.entries(sources)) {
      files[`packages/${name}/dist/${file}`] = source;
      const subpath = file === "index.js" ? "." : `./${file.replace(".js", "")}`;
      exports[subpath] = { default: `./dist/${file}` };
    }
    files[`packages/${name}/package.json`] = JSON.stringify({
      name: `@cropskit/${name}`,
      publishConfig: { exports },
      ...manifest,
    });
  }
  const run = spawnSync(process.execPath, [script, scratchDir(files)], { encoding: "utf8" });
  return { ok: run.status === 0, output: run.stdout + run.stderr };
}

test("passes when every budgeted package is under its limit", () => {
  const { ok, output } = checkSize({ core: { "index.js": moduleOf(4_000) } });
  expect(output).toMatch(/✓ @cropskit\/core 4\.\d+ kB/);
  expect(ok).toBe(true);
});

test("lets react grow to 5 kB", () => {
  const { ok, output } = checkSize({ react: { "index.js": moduleOf(4_650) } });
  expect(output).toMatch(/✓ @cropskit\/react 4\.[6-9]\d kB gzip \(budget 5 kB\)/);
  expect(ok).toBe(true);
});

test.each([
  ["core", 5_500],
  ["react", 5_500],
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

test("fails on an entry point that nobody gave a budget", () => {
  const { ok, output } = checkSize({ core: { "brand-new.js": "export {};" } });
  expect(output).toContain("✗ @cropskit/core/brand-new has no budget");
  expect(ok).toBe(false);
});

test("fails on a package that nobody gave a budget, unless it is private", () => {
  expect(checkSize({ unheard: {} })).toMatchObject({
    ok: false,
    output: expect.stringContaining("✗ @cropskit/unheard has no budget"),
  });
  expect(checkSize({ unheard: {} }, { private: true }).ok).toBe(true);
});

test("holds a command to a budget too, under its own name", () => {
  const publishConfig = { bin: { cropskit: "./dist/index.js" }, exports: {} };
  const within = checkSize({ cli: { "index.js": moduleOf(10_000) } }, { publishConfig });
  expect(within.output).toMatch(/✓ @cropskit\/cli bin cropskit 10\.\d+ kB gzip/);
  expect(within.ok).toBe(true);
  expect(checkSize({ cli: { "index.js": moduleOf(20_500) } }, { publishConfig }).ok).toBe(false);
});

test("every JavaScript entry point we publish has a budget, and no other does", () => {
  type Manifest = {
    name: string;
    private?: boolean;
    publishConfig: {
      exports: Record<string, string | { default: string }>;
      bin?: Record<string, string>;
    };
  };
  const repo = resolve(import.meta.dirname, "../..");
  const published = globSync("packages/*/package.json", { cwd: repo }).flatMap((path) => {
    const manifest: Manifest = JSON.parse(readFileSync(resolve(repo, path), "utf8"));
    if (manifest.private) return [];
    const { exports, bin = {} } = manifest.publishConfig;
    return Object.entries(exports)
      .filter(([, to]) => (typeof to === "string" ? to : to.default).endsWith(".js"))
      .map(([key]) => `${manifest.name}${key.slice(1)}`)
      .concat(Object.keys(bin).map((name) => `${manifest.name} bin ${name}`));
  });
  expect(Object.keys(BUDGETS_KB).toSorted()).toEqual(published.toSorted());
});

/**
 * Fails when an entry point of a package outgrows its gzip budget. Each one is measured by itself,
 * with everything it pulls in, because that is what an app importing it pays.
 * Usage: node scripts/check-size.ts [repo root]   (needs a fresh build)
 */
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { rolldown } from "rolldown";

/** What each package's main entry may weigh. */
const BUDGETS_KB = {
  core: 5,
  react: 4,
  ui: 10,
  walletconnect: 3,
  privy: 3,
  dynamic: 3,
  thirdweb: 3,
  para: 3,
  safe: 3,
  "base-account": 3,
};
/** What any other entry of those packages may weigh, such as `/config`. */
const SUBPATH_BUDGET_KB = 3;
/** Entries that do more than a usual subpath, with a limit of their own. */
const ENTRY_BUDGETS_KB: Partial<Record<string, number>> = {
  "@cropskit/core/pairing": 4,
  // All 15 icons at once. An app pays only for the wallets it imports.
  "@cropskit/walletconnect/catalog": 10,
};

type Manifest = { publishConfig: { exports: Record<string, string | { default: string }> } };

/** The package's JavaScript entry points, as pairs of export key and built file. */
function entriesOf(packageDir: string): (readonly [key: string, file: string])[] {
  const manifest: Manifest = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8"));
  return Object.entries(manifest.publishConfig.exports)
    .map(([key, target]) => [key, typeof target === "string" ? target : target.default] as const)
    .filter(([, file]) => file.endsWith(".js"))
    .map(([key, file]) => [key, join(packageDir, file)] as const);
}

/** Minified, tree-shaken gzip size of one entry point, with all bare imports left external. */
async function gzipKb(input: string): Promise<number> {
  const bundle = await rolldown({ input, external: /^[^./]/, logLevel: "silent" });
  const { output } = await bundle.generate({ format: "esm", minify: true });
  await bundle.close();
  const bytes = output
    .map((file) => gzipSync(file.type === "chunk" ? file.code : file.source).length)
    .reduce((total, size) => total + size, 0);
  return bytes / 1000;
}

const root = resolve(process.argv[2] ?? ".");
const entries = Object.entries(BUDGETS_KB).flatMap(([name, mainBudget]) =>
  entriesOf(join(root, "packages", name)).map(([key, file]) => {
    const specifier = `@cropskit/${name}${key.slice(1)}`;
    const usual = key === "." ? mainBudget : SUBPATH_BUDGET_KB;
    return { specifier, budget: ENTRY_BUDGETS_KB[specifier] ?? usual, file };
  }),
);
const sizes = await Promise.all(entries.map(({ file }) => gzipKb(file)));
for (const [index, { specifier, budget }] of entries.entries()) {
  const size = sizes[index] ?? Infinity;
  const withinBudget = size < budget;
  console.log(
    `${withinBudget ? "✓" : "✗"} ${specifier} ${size.toFixed(2)} kB gzip (budget ${budget} kB)`,
  );
  if (!withinBudget) process.exitCode = 1;
}

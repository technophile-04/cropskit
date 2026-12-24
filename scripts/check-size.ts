/**
 * Fails when a package's published JavaScript outgrows its gzip budget.
 * Usage: node scripts/check-size.ts [repo root]   (needs a fresh build)
 */
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { rolldown } from "rolldown";

const BUDGETS_KB = { core: 5, react: 4, ui: 10 };

type Manifest = { publishConfig: { exports: Record<string, string | { default: string }> } };

/** Minified, tree-shaken gzip size of every JS entry point, with all bare imports left external. */
async function gzipKb(packageDir: string): Promise<number> {
  const manifest: Manifest = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8"));
  const input = Object.values(manifest.publishConfig.exports)
    .map((target) => (typeof target === "string" ? target : target.default))
    .filter((file) => file.endsWith(".js"))
    .map((file) => join(packageDir, file));

  const bundle = await rolldown({ input, external: /^[^./]/, logLevel: "silent" });
  const { output } = await bundle.generate({ format: "esm", minify: true });
  await bundle.close();
  const bytes = output
    .map((file) => gzipSync(file.type === "chunk" ? file.code : file.source).length)
    .reduce((total, size) => total + size, 0);
  return bytes / 1000;
}

const root = resolve(process.argv[2] ?? ".");
for (const [name, budget] of Object.entries(BUDGETS_KB)) {
  const size = await gzipKb(join(root, "packages", name));
  const withinBudget = size < budget;
  console.log(
    `${withinBudget ? "✓" : "✗"} @cropskit/${name} ${size.toFixed(2)} kB gzip (budget ${budget} kB)`,
  );
  if (!withinBudget) process.exitCode = 1;
}

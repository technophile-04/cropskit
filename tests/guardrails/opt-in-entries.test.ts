import { globSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { rolldown } from "rolldown";
import { expect, test } from "vite-plus/test";

const packages = resolve(import.meta.dirname, "../../packages");

/** Everything that ends up in an app that uses all of an entry point, with peers left as imports. */
async function codeOf(entry: string): Promise<string> {
  const bundle = await rolldown({
    input: resolve(packages, entry),
    external: /^[^./]/,
    logLevel: "silent",
  });
  const { output } = await bundle.generate({ format: "esm" });
  await bundle.close();
  return output.map((file) => (file.type === "chunk" ? file.code : "")).join("\n");
}

/** The source of every JavaScript entry point that we publish, such as `core/src/index.ts`. */
const published = globSync("*/package.json", { cwd: packages }).flatMap((path) => {
  type Manifest = { private?: boolean; exports: Record<string, string | { default: string }> };
  const manifest: Manifest = JSON.parse(readFileSync(join(packages, path), "utf8"));
  if (manifest.private) return [];
  return Object.values(manifest.exports)
    .map((target) => join(dirname(path), typeof target === "string" ? target : target.default))
    .filter((file) => /\.tsx?$/.test(file));
});

/** What only the opt-in entry points say to a wallet, a node or `viem`. */
const OPT_IN =
  /viem\/siwe|@cropskit\/(?:core|react)\/(?:capabilities|siwe|experimental)|\bgetCode\b|\bkeccak256\b|wallet_(?:getCapabilities|sendCalls|connect|getAssets|requestExecutionPermissions)\b/;

/**
 * Every published entry point is held to one of the two tests below. It belongs here only if it is
 * there for one of those features, or is a wallet that answers such requests itself.
 */
const OPT_INS = [
  "core/src/capabilities.ts",
  "core/src/siwe.ts",
  "core/src/experimental/erc7715.ts",
  "core/src/experimental/erc7811.ts",
  "core/src/experimental/erc7828.ts",
  "core/src/experimental/erc7846.ts",
  "react/src/capabilities.ts",
  "react/src/siwe.ts",
  "ui/src/siwe.ts",
  "base-account/src/index.ts",
  "dev/src/index.ts",
  "testing/src/index.ts",
  "thirdweb/src/index.ts",
  "walletconnect/src/index.ts",
];

test.each(OPT_INS)("%s is an opt-in, and we would notice", async (entry) => {
  expect(await codeOf(entry)).toMatch(OPT_IN);
});

test.each(published.filter((entry) => !OPT_INS.includes(entry)))(
  "%s costs nothing for the features an app did not import",
  async (entry) => {
    expect(await codeOf(entry)).not.toMatch(OPT_IN);
  },
);

import { resolve } from "node:path";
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

/** What only the opt-in entry points say to a wallet, a node or `viem`. */
const OPT_IN =
  /viem\/siwe|@cropskit\/(?:core|react)\/(?:capabilities|siwe|experimental)|\bgetCode\b|\bkeccak256\b|wallet_(?:getCapabilities|sendCalls|connect|getAssets|requestExecutionPermissions)\b/;

test.each([
  "core/src/capabilities.ts",
  "core/src/siwe.ts",
  "react/src/capabilities.ts",
  "react/src/siwe.ts",
  "ui/src/siwe.ts",
])("%s is an opt-in, and we would notice", async (entry) => {
  expect(await codeOf(entry)).toMatch(OPT_IN);
});

test.each(["core/src/index.ts", "core/src/config.ts", "react/src/index.ts", "ui/src/index.ts"])(
  "%s costs nothing for the features an app did not import",
  async (entry) => {
    expect(await codeOf(entry)).not.toMatch(OPT_IN);
  },
);

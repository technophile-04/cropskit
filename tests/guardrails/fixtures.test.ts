import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vite-plus/test";

const fixtures = resolve(import.meta.dirname, "../tarball/fixtures");

/** Ways a file sets `wagmi` up that let it reconnect wallets by itself. */
function unsafeSetups(source: string): string[] {
  const providers = (source.match(/<WagmiProvider\b[^>]*>/g) ?? []).filter(
    (tag) => !/\breconnectOnMount=\{false\}/.test(tag),
  );
  // Fixtures keep `createConfig` options on their own lines, so the call ends at a lone `})`.
  const configs = (source.match(/\bcreateConfig\(\{.*?\n\s*\}\)/gs) ?? []).filter(
    (call) => !/\bssr: true\b/.test(call),
  );
  return [...providers, ...configs];
}

test("notices a fixture that lets wagmi reconnect by itself", () => {
  expect(unsafeSetups("<WagmiProvider config={config}>")).toHaveLength(1);
  expect(unsafeSetups("<WagmiProvider config={config} reconnectOnMount>")).toHaveLength(1);
  expect(unsafeSetups("createConfig({\n  chains: [mainnet],\n})")).toHaveLength(1);
  expect(unsafeSetups("createConfig({\n  ssr: false,\n})")).toHaveLength(1);
});

test("every tarball fixture sets up wagmi the way packages/react/AGENTS.md says", () => {
  const files = globSync("**/*.{ts,tsx}", { cwd: fixtures });
  const sources = files.map((file) => readFileSync(resolve(fixtures, file), "utf8"));
  const count = (pattern: RegExp) => sources.join("\n").match(pattern)?.length ?? 0;
  expect(count(/<WagmiProvider\b/g)).toBeGreaterThan(0);
  expect(count(/\bcreateConfig\(\{/g)).toBeGreaterThan(0);

  const unsafe = files.flatMap((file, index) =>
    unsafeSetups(sources[index] ?? "").map((setup) => `${file}: ${setup}`),
  );
  expect(unsafe).toEqual([]);
});

/**
 * Fails when an entry point or command of a published package outgrows its gzip budget, or has none. Each one is
 * measured by itself, with everything it pulls in, because that is what an app importing it pays.
 * Usage: node scripts/check-size.ts [repo root]   (needs a fresh build)
 */
import { globSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { rolldown } from "rolldown";

/** What each entry point may weigh. */
export const BUDGETS_KB: Partial<Record<string, number>> = {
  "@cropskit/core": 5,
  // More than half of it is the table of errors, which the main entry brings along anyway.
  "@cropskit/core/capabilities": 4,
  "@cropskit/core/config": 3,
  "@cropskit/core/pairing": 4,
  "@cropskit/core/session": 3,
  "@cropskit/core/siwe": 2,
  "@cropskit/core/experimental/erc7715": 3,
  "@cropskit/core/experimental/erc7811": 4,
  "@cropskit/core/experimental/erc7828": 2,
  "@cropskit/core/experimental/erc7846": 3,
  "@cropskit/react": 4.5,
  "@cropskit/react/capabilities": 3,
  "@cropskit/react/config": 3,
  "@cropskit/react/session": 3,
  "@cropskit/react/siwe": 4,
  "@cropskit/ui": 10,
  "@cropskit/ui/siwe": 3,
  "@cropskit/walletconnect": 3.5,
  // All 15 icons at once. An app pays only for the wallets it imports.
  "@cropskit/walletconnect/catalog": 10,
  "@cropskit/privy": 3,
  "@cropskit/dynamic": 3,
  "@cropskit/thirdweb": 3,
  "@cropskit/para": 3,
  "@cropskit/safe": 3,
  "@cropskit/base-account": 3,
  // Only types, so there is nothing to download.
  "@cropskit/base-account/experimental": 1,
  "@cropskit/dev": 4,
  "@cropskit/dev/local-node": 2,
  // These run in tests, so no visitor ever downloads them.
  "@cropskit/testing": 3.5,
  "@cropskit/testing/conformance": 3,
  // With what its build has inside. Its one dependency, a parser, is not counted.
  "@cropskit/cli bin cropskit": 12,
};

type Manifest = {
  name: string;
  private?: boolean;
  publishConfig: {
    exports: Record<string, string | { default: string }>;
    bin?: Record<string, string>;
  };
};
type Entry = { specifier: string; file: string };

/** The JavaScript entry points and commands that the package in `packageDir` publishes. */
function entriesOf(packageDir: string): Entry[] {
  const manifest: Manifest = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8"));
  if (manifest.private) return [];
  const { exports, bin = {} } = manifest.publishConfig;
  const entries = Object.entries(exports).map(([key, target]) => ({
    specifier: `${manifest.name}${key.slice(1)}`,
    file: join(packageDir, typeof target === "string" ? target : target.default),
  }));
  const commands = Object.entries(bin).map(([name, file]) => ({
    specifier: `${manifest.name} bin ${name}`,
    file: join(packageDir, file),
  }));
  return [...entries, ...commands].filter(({ file }) => file.endsWith(".js"));
}

/** Minified, tree-shaken gzip size of one entry point, with all bare imports left external. */
async function gzipKb(input: string): Promise<number> {
  const bundle = await rolldown({ input, external: /^[^./]/, logLevel: "silent" });
  // Without comments, as an app ships it. Ours are the `@__PURE__` marks, which only its bundler reads.
  const { output } = await bundle.generate({ format: "esm", minify: true, comments: false });
  await bundle.close();
  const bytes = output
    .map((file) => gzipSync(file.type === "chunk" ? file.code : file.source).length)
    .reduce((total, size) => total + size, 0);
  return bytes / 1000;
}

async function check({ specifier, file }: Entry): Promise<{ ok: boolean; line: string }> {
  const budget = BUDGETS_KB[specifier];
  if (budget === undefined)
    return {
      ok: false,
      line: `✗ ${specifier} has no budget. Add one to BUDGETS_KB in scripts/check-size.ts.`,
    };
  const size = await gzipKb(file);
  const ok = size < budget;
  return {
    ok,
    line: `${ok ? "✓" : "✗"} ${specifier} ${size.toFixed(2)} kB gzip (budget ${budget} kB)`,
  };
}

if (import.meta.main) {
  const root = resolve(process.argv[2] ?? ".");
  const entries = globSync("packages/*/package.json", { cwd: root })
    .toSorted()
    .flatMap((path) => entriesOf(join(root, dirname(path))));
  for (const { ok, line } of await Promise.all(entries.map(check))) {
    console.log(line);
    if (!ok) process.exitCode = 1;
  }
}

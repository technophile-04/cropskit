import { defineConfig } from "vite-plus";

export default defineConfig({
  fmt: {
    ignorePatterns: ["docs/adr/**", "GLOSSARY.md"],
  },
  lint: {
    ignorePatterns: ["dist/**", "tests/tarball/fixtures/**"],
    options: { typeAware: true, typeCheck: true },
    jsPlugins: ["./tooling/oxlint/core-purity.ts"],
    plugins: ["eslint", "typescript", "unicorn", "oxc", "import"],
    categories: { correctness: "error", suspicious: "error" },
    rules: {
      // Its autofix empties `export {}` package shells, which then fail `no-empty-file`.
      "unicorn/require-module-specifiers": "off",
      "import/no-cycle": "error",
    },
    overrides: [
      {
        files: ["packages/core/src/**"],
        excludeFiles: ["packages/core/src/env-browser.ts"],
        rules: { "cropskit/no-ambient-env": "error" },
      },
      {
        files: ["packages/*/src/**", "packages/*/test/**"],
        rules: { "cropskit/no-internal-imports": "error" },
      },
      {
        files: ["packages/core/src/**", "packages/react/src/**"],
        rules: { "cropskit/no-wallet-brands": "error" },
      },
    ],
  },
  test: {
    projects: [
      { test: { name: "unit", include: ["packages/*/test/**/*.test.{ts,tsx}"] } },
      {
        test: {
          name: "guardrails",
          include: ["tests/guardrails/**/*.test.ts"],
          testTimeout: 30_000,
        },
      },
      { test: { name: "tarball", include: ["tests/tarball/*.test.ts"], testTimeout: 300_000 } },
    ],
  },
  pack: {
    workspace: ["packages/*"],
    entry: ["src/{index,config,conformance,pairing,catalog}.ts"],
    format: "esm",
    platform: "neutral",
    target: "es2023",
    dts: true,
  },
});

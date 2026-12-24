import { defineConfig } from "vite-plus";

export default defineConfig({
  fmt: {
    ignorePatterns: ["docs/adr/**", "GLOSSARY.md"],
  },
  lint: {
    ignorePatterns: ["dist/**", "tests/tarball/fixtures/**"],
    options: { typeAware: true, typeCheck: true },
    jsPlugins: ["./tooling/oxlint/core-purity.ts"],
    categories: { correctness: "error", suspicious: "error" },
    rules: {
      // Its autofix empties `export {}` package shells, which then fail `no-empty-file`.
      "unicorn/require-module-specifiers": "off",
    },
    overrides: [
      {
        files: ["packages/core/src/**"],
        excludeFiles: ["packages/core/src/env-browser.ts"],
        rules: { "cropskit/no-ambient-env": "error" },
      },
    ],
  },
  test: {
    projects: [
      { test: { name: "unit", include: ["packages/*/test/**/*.test.ts"] } },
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
    entry: ["src/{index,config,conformance}.ts"],
    format: "esm",
    platform: "neutral",
    target: "es2023",
    dts: true,
  },
});

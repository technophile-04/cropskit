import { globSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";

const standIn = (path: string): string => resolve(import.meta.dirname, "packages", path);

export default defineConfig({
  fmt: {
    // Not formatted: prose that we own by hand, and files that scripts write.
    ignorePatterns: [
      "docs/adr/**",
      "GLOSSARY.md",
      "packages/cli/src/recipes.json",
      "benchmarks/results.json",
      "**/routeTree.gen.ts",
      "apps/web/docs-urls.json",
      // It splits inline code inside a component, and MDX then renders the JSX in it.
      "apps/web/content/**",
    ],
  },
  lint: {
    // The blocks import from the app they get copied into. A test compiles them there.
    ignorePatterns: [
      "dist/**",
      "tests/tarball/fixtures/**",
      "evals/fixtures/**",
      "benchmarks/apps/**",
      "registry/**",
      "**/routeTree.gen.ts",
    ],
    options: { typeAware: true, typeCheck: true },
    jsPlugins: ["./tooling/oxlint/core-purity.ts"],
    plugins: ["eslint", "typescript", "unicorn", "oxc", "import"],
    categories: { correctness: "error", suspicious: "error" },
    rules: {
      // Its autofix empties `export {}` package shells, which then fail `no-empty-file`.
      "unicorn/require-module-specifiers": "off",
      "import/no-cycle": "error",
      "import/no-unassigned-import": ["error", { allow: ["**/*.css"] }],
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
      {
        test: {
          name: "unit",
          include: ["packages/*/test/**/*.test.{ts,tsx}"],
          exclude: ["packages/ui/**"],
        },
      },
      {
        test: {
          name: "integration",
          root: "tests/integration",
          include: ["*.test.{ts,tsx}"],
        },
        // Every adapter at once, each on the stand-in for its vendor's SDK that its own tests use.
        resolve: {
          // A component of the site has a copy of its own, with a context that nobody provides.
          dedupe: ["wagmi", "@tanstack/react-query", "react", "react-dom"],
          alias: {
            "@privy-io/react-auth": standIn("privy/test/privy-sdk.ts"),
            "@dynamic-labs/sdk-react-core": standIn("dynamic/test/dynamic-sdk.ts"),
            "thirdweb/react": standIn("thirdweb/test/thirdweb-sdk.ts"),
            "@getpara/react-sdk/evm/actions": standIn("para/test/para-sdk.ts"),
            "@getpara/react-sdk": standIn("para/test/para-sdk.ts"),
            "@base-org/account": standIn("base-account/test/base-account-sdk.ts"),
          },
        },
      },
      {
        test: {
          name: "browser",
          include: ["packages/ui/test/**/*.test.tsx", "apps/web/src/**/*.test.tsx"],
          testTimeout: 15_000,
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: "chromium", viewport: { width: 1024, height: 768 } }],
            traceView: "failure-only",
            screenshotFailures: false,
          },
        },
      },
      {
        test: {
          name: "guardrails",
          include: ["tests/guardrails/**/*.test.ts"],
          testTimeout: 30_000,
        },
      },
      {
        test: {
          name: "playground",
          include: ["tests/playground/*.test.ts"],
          // As long as the pages give an element to appear, because a busy runner is slow.
          expect: { poll: { timeout: 10_000 } },
          testTimeout: 40_000,
          globalSetup: "tests/playground/serve-site.ts",
          // Each test loads a page of its own, and the runner of CI has few cores to start them with.
          maxConcurrency: process.env.CI ? 2 : 5,
        },
      },
      {
        test: {
          name: "tarball",
          include: ["tests/tarball/*.test.ts"],
          testTimeout: 300_000,
          // Deleting whole apps takes a while when everything else runs too.
          hookTimeout: 60_000,
        },
      },
      {
        test: {
          name: "evals",
          include: ["evals/*.test.ts"],
          testTimeout: 300_000,
          hookTimeout: 120_000,
          maxConcurrency: 7,
        },
      },
    ],
  },
  pack: [
    {
      workspace: ["packages/*", "!packages/cli"],
      entry: [
        "src/{index,config,capabilities,catalog,conformance,experimental,local-node,pairing,session,siwe}.ts",
        "src/experimental/erc*.ts",
      ],
      format: "esm",
      platform: "neutral",
      target: "es2023",
      dts: true,
      // Only `@cropskit/ui` has these. It is plain CSS, so there is nothing to build.
      copy: ({ cwd }) => globSync("src/styles.{css,d.ts}", { cwd }),
    },
    {
      workspace: ["packages/cli"],
      entry: ["src/bin.ts"],
      format: "esm",
      platform: "node",
      // `.js`, like everything else we publish.
      fixedExtension: false,
      target: "es2023",
      dts: false,
    },
  ],
});

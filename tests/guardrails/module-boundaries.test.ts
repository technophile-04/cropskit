import { describe, expect, test } from "vite-plus/test";
import { check, checkFiles } from "./lint-workspace.ts";

describe("module boundaries", () => {
  test.each([
    ["a sibling package's source", "packages/react/src/probe.ts", "@cropskit/core/src/session.ts"],
    ["a sibling package's build", "packages/react/src/probe.ts", "@cropskit/core/dist/index.js"],
    ["a sibling package by path", "packages/react/src/probe.ts", "../../core/src/session.ts"],
    ["a sibling package from a nested file", "packages/ui/src/a/b.ts", "../../../core/src/env.ts"],
    ["a package's internals in its tests", "packages/core/test/probe.test.ts", "../src/env.ts"],
  ])("rejects importing %s", (_, path, specifier) => {
    const { ok, output } = check(
      path,
      `import { a } from "${specifier}";
export * from "${specifier}";
export { b } from "${specifier}";
export const load = (): Promise<unknown> => import("${specifier}");
console.log(a);`,
    );
    expect(output.split(`\`${specifier}\` is internal to another package`)).toHaveLength(4 + 1);
    expect(ok).toBe(false);
  });

  test("allows public entries, a package's own files and its test helpers", () => {
    const { output } = checkFiles({
      "packages/react/src/probe.ts":
        'export { VERSION } from "@cropskit/core";\nexport * from "@cropskit/core/config";\nexport * from "./own.ts";',
      "packages/react/src/own.ts": 'export * from "./deep/own.ts";',
      "packages/react/src/deep/own.ts": 'export type { x } from "../other.ts";',
      "packages/react/src/other.ts": "export const x = 1;",
      "packages/react/test/probe.test.ts": 'import "./helper.ts";',
      "packages/react/test/helper.ts": "export const y = 1;",
    });
    expect(output).not.toContain("is internal to another package");
  });

  test("rejects circular imports", () => {
    const { ok, output } = checkFiles({
      "packages/react/src/a.ts": 'import { b } from "./b.ts";\nexport const a = (): number => b();',
      "packages/react/src/b.ts": 'import { c } from "./c.ts";\nexport const b = (): number => c();',
      "packages/react/src/c.ts":
        'import { a } from "./a.ts";\nexport const c = (): number => a() + 1;',
    });
    expect(output).toContain("no-cycle");
    expect(ok).toBe(false);
  });
});

describe("wallet brands", () => {
  test.each([
    ["a string", "packages/core/src/probe.ts", 'export const x: string = "io.metamask";'],
    ["a template", "packages/react/src/probe.ts", "export const x: string = `Open Rainbow now`;"],
    [
      "a flag",
      "packages/core/src/probe.ts",
      "export const x = (p: { isRabby: boolean }): boolean => p.isRabby;",
    ],
    ["an identifier", "packages/react/src/probe.ts", "export const coinbaseWallet = 1;"],
    [
      "JSX text",
      "packages/react/src/probe.tsx",
      "export const x: unknown = <p>Install Phantom</p>;",
    ],
  ])("rejects one hardcoded as %s", (_, path, source) => {
    const { ok, output } = check(path, source);
    expect(output).toContain("Wallet brands stay out of core and react");
    expect(ok).toBe(false);
  });

  test("allows them in adapters and in tests", () => {
    const { output } = checkFiles({
      "packages/walletconnect/src/probe.ts": 'export const x = "Rainbow";',
      "packages/core/test/probe.test.ts": 'export const x = "io.metamask";',
    });
    expect(output).not.toContain("Wallet brands stay out");
  });
});

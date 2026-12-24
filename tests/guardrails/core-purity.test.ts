import { describe, expect, test } from "vite-plus/test";
import { check } from "./lint-workspace.ts";

describe("core purity", () => {
  test.each([
    ["window", "export const x: number = window.innerWidth;"],
    ["document", "export const x: string = document.title;"],
    ["localStorage", 'export const x: string | null = localStorage.getItem("k");'],
    ["sessionStorage", 'export const x: string | null = sessionStorage.getItem("k");'],
    ["Date.now()", "export const x: number = Date.now();"],
  ])("rejects %s in core source", (name, source) => {
    const { ok, output } = check("packages/core/src/probe.ts", source);
    expect(output).toContain(`\`${name}\` is off-limits in @cropskit/core`);
    expect(ok).toBe(false);
  });

  test.each([
    ["localStorage", "export const x: Storage = globalThis.localStorage;"],
    ["document", 'export const x: Document = globalThis["document"];'],
    [
      "sessionStorage",
      "export const { sessionStorage: x }: { sessionStorage: Storage } = globalThis;",
    ],
    ["window", "export const x: boolean = typeof window === 'undefined';"],
    ["Date.now()", 'export const x: number = Date["now"]();'],
    ["Date.now()", "export const x: number = globalThis.Date.now();"],
    ["Date.now()", "export const x: () => number = Date.now;"],
    ["localStorage", "export const x: Storage = (globalThis as unknown as Window).localStorage;"],
    ["Date.now()", "const { now } = Date;\nexport const x: number = now();"],
    ["new Date()", "export const x: number = new Date().getTime();"],
    ["new Date()", "export const x: number = new globalThis.Date().getTime();"],
    ["Date()", "export const x: string = Date();"],
    ["performance.now()", "export const x: number = performance.now();"],
    ["performance.now()", "export const { now: x }: Performance = performance;"],
    ["setTimeout", "export const x: unknown = setTimeout(() => {}, 1);"],
    ["setInterval", "export const x: unknown = globalThis.setInterval(() => {}, 1);"],
  ])("rejects %s reached as: %s", (name, source) => {
    const { ok, output } = check("packages/core/src/probe.ts", source);
    expect(output).toContain(`\`${name}\` is off-limits in @cropskit/core`);
    expect(ok).toBe(false);
  });

  test.each([
    [
      "the browser env adapter",
      "packages/core/src/env-browser.ts",
      "export const x: number = Date.now() + window.innerWidth;",
    ],
    ["other packages", "packages/dev/src/probe.ts", "export const x: number = window.innerWidth;"],
    [
      "an injected env",
      "packages/core/src/probe.ts",
      `type Env = { now(): number; localStorage: Storage };
export const read = (env: Env): string | null => env.localStorage.getItem(String(env.now()));`,
    ],
    [
      "a parameter that shadows a global",
      "packages/core/src/probe.ts",
      "export const read = (window: { innerWidth: number }): number => window.innerWidth;",
    ],
    [
      "dates built from a given time",
      "packages/core/src/probe.ts",
      "export const iso = (ms: number): string => new Date(ms).toISOString();",
    ],
  ])("allows %s", (_, path, source) => {
    const { ok, output } = check(path, source);
    expect(output).not.toContain("off-limits");
    expect(ok).toBe(true);
  });
});

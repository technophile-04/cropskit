import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "vite-plus/test";

const repo = resolve(import.meta.dirname, "../..");
const read = (path: string): string => readFileSync(resolve(repo, path), "utf8");

test("AGENTS.md stays within 8 KiB", () => {
  expect(Buffer.byteLength(read("AGENTS.md"))).toBeLessThanOrEqual(8 * 1024);
});

describe.each(["AGENTS.md", "CODING_STANDARDS.md", "CONTRIBUTING.md", "NON-GOALS.md", "README.md"])(
  "%s",
  (doc) => {
    test("has no file:line references, which rot on the next edit", () => {
      expect(read(doc).match(/[\w-]+\.(?:tsx?|m?js|json|ya?ml|md|css):\d+/g)).toBeNull();
    });

    test("links only to files that exist", () => {
      const links = [...read(doc).matchAll(/\]\((?!https?:|#)([^)#]+)/g)].map(
        ([, path = ""]) => path,
      );
      expect(links.filter((path) => !existsSync(resolve(repo, path)))).toEqual([]);
    });
  },
);

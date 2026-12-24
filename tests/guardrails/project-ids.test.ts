import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vite-plus/test";

const repo = resolve(import.meta.dirname, "../..");
const hasProjectId = (file: string): boolean =>
  /(?<![\da-f])[\da-f]{32}(?![\da-f])/i.test(readFileSync(resolve(repo, file), "utf8"));

test("nothing that we publish has a WalletConnect project id in it", () => {
  const files = globSync("{packages/*/{src,skills}/**/*.*,packages/*/*.md,registry/*}", {
    cwd: repo,
  });
  expect(files.length).toBeGreaterThan(50);
  // An app would share the quota and the allowed domains of a project that it does not own.
  const found = files.filter(hasProjectId);
  expect(found).toEqual([]);
  // The playground is not published, and has one. It shows that this test would find another.
  expect(hasProjectId("apps/playground/src/relay-project.ts")).toBe(true);
});

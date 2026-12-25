import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { expect, test } from "vite-plus/test";
import { scratchDir } from "./scratch.ts";

const script = resolve(import.meta.dirname, "../../scripts/check-react.ts");

const HEALTHY = "export function Label({ text }: { text: string }) {\n  return <p>{text}</p>;\n}\n";
const UNHEALTHY = `import { useEffect, useState } from "react";
export function Total({ items }: { items: number[] }) {
  const [total, setTotal] = useState(0);
  useEffect(() => {
    setTotal(items.length);
  }, [items]);
  return <p>{total}</p>;
}
`;

/** Runs the health check over a repo whose `react` package holds only this source. */
function checkReact(
  source: string,
  others: Record<string, string> = {},
): { ok: boolean; output: string } {
  const root = scratchDir({
    "package.json": JSON.stringify({ private: true }),
    "packages/core/package.json": JSON.stringify({ name: "@cropskit/core" }),
    "packages/core/src/index.ts": "export {};",
    "packages/react/package.json": JSON.stringify({
      name: "@cropskit/react",
      peerDependencies: { react: ">=19" },
    }),
    "packages/react/src/index.tsx": source,
    ...others,
  });
  const run = spawnSync(process.execPath, [script, root], { encoding: "utf8" });
  return { ok: run.status === 0, output: run.stdout + run.stderr };
}

test("passes a healthy package, and skips those without React", () => {
  const { ok, output } = checkReact(HEALTHY);
  expect(output).toBe("✓ @cropskit/react\n");
  expect(ok).toBe(true);
});

test("fails on a warning, and names the rule and the file", () => {
  const { ok, output } = checkReact(UNHEALTHY);
  expect(output).toMatch(/✗ @cropskit\/react\n\s+src\/index\.tsx:\d+ \S+/);
  expect(ok).toBe(false);
});

const APP = {
  "apps/site/package.json": JSON.stringify({ name: "site", dependencies: { react: "^19" } }),
  "apps/site/src/label.tsx": HEALTHY,
};

test("checks the apps too", () => {
  const { ok, output } = checkReact(HEALTHY, { ...APP, "apps/site/src/total.tsx": UNHEALTHY });
  expect(output).toMatch(/✗ site\n\s+src\/total\.tsx:\d+ [^\n]+\n✓ @cropskit\/react\n/);
  expect(ok).toBe(false);
});

test("skips what a build wrote, but not the source next to it", () => {
  const bundle = "export const page = (data) => `<script>${JSON.stringify(data)}</script>`;\n";
  const built = {
    ...APP,
    "apps/site/.output/server/page.mjs": bundle,
    "apps/site/.vercel/output/page.mjs": bundle,
    "apps/site/dist/page.mjs": bundle,
  };
  expect(checkReact(HEALTHY, built)).toEqual({ ok: true, output: "✓ site\n✓ @cropskit/react\n" });
  const { ok, output } = checkReact(HEALTHY, { ...built, "apps/site/src/page.mjs": bundle });
  expect(output).toMatch(/✗ site\n {2}src\/page\.mjs:1 [^\n]+\n✓/);
  expect(ok).toBe(false);
});

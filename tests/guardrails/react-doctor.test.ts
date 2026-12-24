import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { expect, test } from "vite-plus/test";
import { scratchDir } from "./scratch.ts";

const script = resolve(import.meta.dirname, "../../scripts/check-react.ts");

/** Runs the health check over a repo whose `react` package holds only this source. */
function checkReact(source: string): { ok: boolean; output: string } {
  const root = scratchDir({
    "package.json": JSON.stringify({ private: true }),
    "packages/core/package.json": JSON.stringify({ name: "@cropskit/core" }),
    "packages/core/src/index.ts": "export {};",
    "packages/react/package.json": JSON.stringify({
      name: "@cropskit/react",
      peerDependencies: { react: ">=19" },
    }),
    "packages/react/src/index.tsx": source,
  });
  const run = spawnSync(process.execPath, [script, root], { encoding: "utf8" });
  return { ok: run.status === 0, output: run.stdout + run.stderr };
}

test("passes a healthy package, and skips those without React", () => {
  const { ok, output } = checkReact(
    "export function Label({ text }: { text: string }) {\n  return <p>{text}</p>;\n}\n",
  );
  expect(output).toBe("✓ @cropskit/react\n");
  expect(ok).toBe(true);
});

test("fails on a warning, and names the rule and the file", () => {
  const { ok, output } = checkReact(
    `import { useEffect, useState } from "react";
export function Total({ items }: { items: number[] }) {
  const [total, setTotal] = useState(0);
  useEffect(() => {
    setTotal(items.length);
  }, [items]);
  return <p>{total}</p>;
}
`,
  );
  expect(output).toMatch(/✗ @cropskit\/react\n\s+src\/index\.tsx:\d+ \S+/);
  expect(ok).toBe(false);
});

import { globSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { expect, test } from "vite-plus/test";

// `import/no-cycle` covers files inside a package. This covers the edges between packages, which
// together rule out any circular import across `packages/*/src`.

const packagesDir = resolve(import.meta.dirname, "../../packages");
const names = globSync("*/package.json", { cwd: packagesDir }).map((path) => path.split("/")[0]);

type Manifest = Partial<Record<"dependencies" | "peerDependencies", Record<string, string>>>;

function declaredBy(name: string): string[] {
  const manifest: Manifest = JSON.parse(
    readFileSync(join(packagesDir, name, "package.json"), "utf8"),
  );
  return Object.keys({ ...manifest.dependencies, ...manifest.peerDependencies });
}
const siblingsOf = (name: string): string[] =>
  declaredBy(name)
    .filter((dependency) => dependency.startsWith("@cropskit/"))
    .map((dependency) => basename(dependency));

/** The first cycle reachable from `path`'s last package, or undefined. */
function findCycle(path: readonly string[]): readonly string[] | undefined {
  for (const next of siblingsOf(path.at(-1) ?? "")) {
    if (path.includes(next)) return [...path, next];
    const cycle = findCycle([...path, next]);
    if (cycle) return cycle;
  }
  return undefined;
}

test.each(names)("%s does not depend on itself through other packages", (name = "") => {
  expect(findCycle([name])).toBeUndefined();
});

test.each(names)("%s declares every package its source imports", (name = "") => {
  const imported = globSync("src/**/*.{ts,tsx}", { cwd: join(packagesDir, name) }).flatMap((file) =>
    [
      ...readFileSync(join(packagesDir, name, file), "utf8").matchAll(
        /(?:from|import)\s*\(?\s*"((?:@[^/"]+\/)?[^./"][^/"]*)/g,
      ),
    ].map(([, dependency = ""]) => dependency),
  );
  const declared = new Set(declaredBy(name));
  expect(imported.filter((dependency) => !declared.has(dependency))).toEqual([]);
});

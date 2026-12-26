import { globSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { parseSync, Visitor } from "rolldown/utils";
import { expect, test } from "vite-plus/test";

// `import/no-cycle` covers files inside a package. This covers the edges between packages, which
// together rule out any circular import across `packages/*/src`.

const packagesDir = resolve(import.meta.dirname, "../../packages");
const names = globSync("*/package.json", { cwd: packagesDir }).map((path) => path.split("/")[0]);

type Manifest = Partial<
  Record<"dependencies" | "peerDependencies" | "devDependencies" | "bin", Record<string, string>>
> & {
  private?: boolean;
  peerDependenciesMeta?: Record<string, { optional?: boolean }>;
  exports?: Record<string, unknown>;
  publishConfig?: { exports?: Record<string, unknown> };
};

function declaredBy(name: string): string[] {
  const { dependencies, peerDependencies, devDependencies, bin }: Manifest = JSON.parse(
    readFileSync(join(packagesDir, name, "package.json"), "utf8"),
  );
  // The build of a command has its dev dependencies inside, so that nobody has to install them.
  return Object.keys({ ...dependencies, ...peerDependencies, ...(bin && devDependencies) });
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

/** The packages that a module imports. Code inside a string, such as a snippet to print, is not one. */
function importsOf(file: string, source: string): string[] {
  const found: string[] = [];
  const add = ({ source: from }: { source: object | null }): void => {
    if (from && "value" in from && typeof from.value === "string") found.push(from.value);
  };
  new Visitor({
    ImportDeclaration: add,
    ExportNamedDeclaration: add,
    ExportAllDeclaration: add,
    ImportExpression: add,
    TSImportType: add,
  }).visit(parseSync(file, source).program);
  return found.flatMap((specifier) => /^(?:@[^/]+\/)?[^./][^/]*/.exec(specifier)?.[0] ?? []);
}

test("sees every kind of import, and no snippet", () => {
  const source = `import a from "a/b"; export * from "@b/c/d"; export { e } from "e"; import "f";
    const lazy = () => import("g"); type H = import("h").H; import "./local";
    const snippet = 'import "no"';`;
  expect(importsOf("a.ts", source).toSorted()).toEqual(["@b/c", "a", "e", "f", "g", "h"]);
});

test.each(names)("%s declares every package its source imports", (name = "") => {
  const cwd = join(packagesDir, name);
  const imported = globSync("src/**/*.{ts,tsx}", { cwd }).flatMap((file) =>
    importsOf(file, readFileSync(join(cwd, file), "utf8")),
  );
  const declared = new Set(declaredBy(name));
  const missing = imported.filter(
    (dependency) => !declared.has(dependency) && !dependency.startsWith("node:"),
  );
  expect(missing).toEqual([]);
});

/** `@cropskit/testing/conformance` needs Vitest, and the mock wallets next to it do not. */
const OPTIONAL = ["testing"];

test.each(names.filter((name = "") => !OPTIONAL.includes(name)))(
  "%s has package managers warn about every peer it cannot do without",
  (name = "") => {
    const { peerDependenciesMeta = {} }: Manifest = JSON.parse(
      readFileSync(join(packagesDir, name, "package.json"), "utf8"),
    );
    expect(peerDependenciesMeta).toEqual({});
  },
);

/** `exports` is for the workspace, and pnpm swaps in `publishConfig.exports` when it packs. */
test.each(names)("%s publishes every entry point that the workspace has", (name = "") => {
  const manifest: Manifest = JSON.parse(
    readFileSync(join(packagesDir, name, "package.json"), "utf8"),
  );
  if (manifest.private) return;
  const published = Object.keys(manifest.publishConfig?.exports ?? {});
  expect(published.toSorted()).toEqual(Object.keys(manifest.exports ?? {}).toSorted());
});

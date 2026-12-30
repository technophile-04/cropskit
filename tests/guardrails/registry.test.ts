import { existsSync, globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { registrySchema } from "shadcn/schema";
import { expect, test } from "vite-plus/test";

const repo = resolve(import.meta.dirname, "../..");
const read = (path: string): string => readFileSync(resolve(repo, path), "utf8");

// This throws unless the file is what the shadcn CLI expects.
const { items } = registrySchema.parse(JSON.parse(read("registry.json")));

test("the files that registry.json lists exist, and it lists every block", () => {
  const files = items.flatMap(({ files: listed = [] }) => listed.map(({ path }) => path));
  expect(files.filter((path) => !existsSync(resolve(repo, path)))).toEqual([]);
  const listed = new Set(files);
  expect(globSync("registry/*.tsx", { cwd: repo }).filter((path) => !listed.has(path))).toEqual([]);
});

type Manifest = { version: string; peerDependencies?: Record<string, string> };
const manifestOf = (name: string): Manifest => JSON.parse(read(`packages/${name}/package.json`));
const oursIn = (names: readonly string[]): string[] =>
  names.filter((name) => name.startsWith("@cropskit/"));

test.each(items)("$name asks for this release of what it imports, and of its peers", (block) => {
  const sources = (block.files ?? []).map(({ path }) => read(path)).join("\n");
  const imported = [...sources.matchAll(/ from "@cropskit\/([\w-]+)/g)].map(
    ([, name = ""]) => name,
  );
  expect(imported.length).toBeGreaterThan(0);
  const peers = imported.flatMap((name) =>
    oursIn(Object.keys(manifestOf(name).peerDependencies ?? {})).map(
      (peer) => peer.split("/")[1] ?? "",
    ),
  );
  const expected = [...new Set([...imported, ...peers])].map(
    (name) => `@cropskit/${name}@^${manifestOf(name).version}`,
  );
  expect(oursIn(block.dependencies ?? []).toSorted()).toEqual(expected.toSorted());
});

/** What `data-slot`, or the `slot` prop of a small helper, can be in these files. */
const slotsIn = (pattern: string): Set<string> =>
  new Set(
    globSync(pattern, { cwd: repo }).flatMap((path) =>
      [
        ...read(path).matchAll(/(?:\b(?:data-)?slot=|"data-slot": )(?:"([^"]+)"|\{([^}]+)\})/g),
      ].flatMap(
        ([, name, expression = ""]) =>
          name ?? [...expression.matchAll(/"([^"]+)"/g)].map(([, option = ""]) => option),
      ),
    ),
  );

test("the blocks have no slot of their own: tests written against the kit keep working", () => {
  const kit = slotsIn("packages/ui/src/*.tsx");
  const blocks = [...slotsIn("registry/*.tsx")];
  expect(blocks.length).toBeGreaterThan(20);
  expect(blocks.filter((slot) => !kit.has(slot))).toEqual([]);
});

test("the kit's stylesheet leaves the blocks alone, for apps that replace one surface", () => {
  const styled = globSync("registry/*.tsx", { cwd: repo }).filter((path) =>
    read(path).includes("data-cropskit"),
  );
  expect(styled).toEqual([]);
});

test("neither the blocks nor the kit's connect views show users the advice for developers", () => {
  const files = [...globSync("registry/*.tsx", { cwd: repo }), "packages/ui/src/connect-modal.tsx"];
  expect(files.filter((path) => read(path).includes("error.remediation"))).toEqual([]);
});

test("the button of the blocks says which account is connected, as the kit's does", () => {
  for (const path of ["registry/cropskit-account.tsx", "packages/ui/src/connect-button.tsx"])
    expect(read(path), path).toContain("data-address={");
});

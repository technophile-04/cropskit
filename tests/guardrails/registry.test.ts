import { existsSync, globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { registrySchema } from "shadcn/schema";
import { expect, test } from "vite-plus/test";

const repo = resolve(import.meta.dirname, "../..");
const read = (path: string): string => readFileSync(resolve(repo, path), "utf8");

test("registry.json is what the shadcn CLI expects, and its files exist", () => {
  const { items } = registrySchema.parse(JSON.parse(read("registry.json")));
  const files = items.flatMap(({ files: listed = [] }) => listed.map(({ path }) => path));
  expect(files.filter((path) => !existsSync(resolve(repo, path)))).toEqual([]);
  const listed = new Set(files);
  expect(globSync("registry/*.tsx", { cwd: repo }).filter((path) => !listed.has(path))).toEqual([]);
});

test("the blocks ask for the release of cropskit that they were written for", () => {
  const { items } = registrySchema.parse(JSON.parse(read("registry.json")));
  const ours = items.flatMap(({ dependencies = [] }) =>
    dependencies.filter((dependency) => dependency.startsWith("@cropskit/")),
  );
  expect(ours.length).toBeGreaterThan(0);
  const outdated = ours.filter((dependency) => {
    const [, name = "", range] = /^@cropskit\/([^@]+)(?:@(.+))?$/.exec(dependency) ?? [];
    const { version }: { version: string } = JSON.parse(read(`packages/${name}/package.json`));
    return range !== `^${version}`;
  });
  expect(outdated).toEqual([]);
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

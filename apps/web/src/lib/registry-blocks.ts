import registry from "../../../../registry.json";

/** The files that a block may consist of. */
const sources = import.meta.glob<string>(
  ["../../../../registry/*.tsx", "../../../../packages/ui/src/*.{ts,tsx}"],
  { query: "?raw", import: "default" },
);

async function sourceOf(path: string): Promise<string> {
  const load = sources[`../../../../${path}`];
  if (!load)
    throw new Error(
      `${path} has no source here. Add its folder to \`sources\` in apps/web/src/lib/registry-blocks.ts`,
    );
  return load();
}

/** A block as `shadcn build` writes it: its entry in `registry.json`, with the source of each file. */
export async function registryBlock(name: string): Promise<object | undefined> {
  const block = registry.items.find((item) => item.name === name);
  if (!block) return undefined;
  const files = block.files.map(async (file) => ({ ...file, content: await sourceOf(file.path) }));
  return {
    $schema: "https://ui.shadcn.com/schema/registry-item.json",
    ...block,
    files: await Promise.all(files),
  };
}

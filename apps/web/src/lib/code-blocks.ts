/** What the plugins for code blocks have in common. */
import type { rehypeCodeDefaultOptions } from "fumadocs-core/mdx-plugins";
import type { Code, Nodes, Root } from "mdast";

export type Transformer = NonNullable<(typeof rehypeCodeDefaultOptions)["transformers"]>[number];

/** Every code block of a page, in order. */
export function codeBlocks(tree: Root): Code[] {
  const blocks: Code[] = [];
  const visit = (node: Nodes): void => {
    if (node.type === "code") blocks.push(node);
    if ("children" in node) for (const child of node.children) visit(child);
  };
  visit(tree);
  return blocks;
}

/** What follows the language on a block's fence. */
export const metaOf = (options: { meta?: { __raw?: string | undefined } | undefined }): string =>
  // oxlint-disable-next-line no-underscore-dangle -- Shiki's name for the rest of the fence
  options.meta?.__raw ?? "";

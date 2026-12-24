/**
 * Folds: lines of an example that are not its point, such as imports, stay hidden until the reader
 * asks for them. Wrap them in `// [!fold]` and `// [!endfold]`.
 */
import type { rehypeCodeDefaultOptions } from "fumadocs-core/mdx-plugins";
import type { Code, Nodes, Root } from "mdast";

type Transformer = NonNullable<(typeof rehypeCodeDefaultOptions)["transformers"]>[number];

const START = "// [!fold]";
const END = "// [!endfold]";

/** Takes the markers out, and notes in the block's meta which lines they were around. */
function foldBlock(node: Code): void {
  if (!node.value.includes(START)) return;
  const folded: number[] = [];
  const lines: string[] = [];
  let isFolded = false;
  for (const line of node.value.split("\n")) {
    if (line.trim() === START) isFolded = true;
    else if (line.trim() === END) isFolded = false;
    else if (lines.push(line) && isFolded) folded.push(lines.length);
  }
  node.value = lines.join("\n");
  node.meta = `${node.meta ?? ""} fold="${folded.join(",")}"`.trim();
}

function visit(node: Nodes): void {
  if (node.type === "code") foldBlock(node);
  if ("children" in node) for (const child of node.children) visit(child);
}

export const remarkFold = () => (tree: Root) => visit(tree);

const metaOf = (options: { meta?: { __raw?: string | undefined } | undefined }): string =>
  // oxlint-disable-next-line no-underscore-dangle -- Shiki's name for the rest of the fence
  options.meta?.__raw ?? "";

/** Marks the folded lines, and the block that has them, for `Pre` in `components/code.tsx`. */
export const foldTransformer: Transformer = {
  name: "cropskit:fold",
  line(node, line) {
    const [, folded = ""] = /\bfold="([\d,]+)"/.exec(metaOf(this.options)) ?? [];
    if (folded.split(",").includes(String(line))) this.addClassToHast(node, "folded");
  },
  pre(node) {
    if (/\bfold="/.test(metaOf(this.options))) node.properties["data-folds"] = "";
  },
};

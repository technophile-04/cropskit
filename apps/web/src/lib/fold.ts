/**
 * Folds: lines of an example that are not its point, such as imports, stay hidden until the reader
 * asks for them. Wrap them in `// [!fold]` and `// [!endfold]`. A long signature folds by itself.
 */
import type { Code, Root } from "mdast";
import { isSignature } from "../../../../scripts/docs/examples";
import { codeBlocks, metaOf, type Transformer } from "./code-blocks";

const START = "// [!fold]";
const END = "// [!endfold]";
/** A signature with this many lines folds to its first one. */
const LONG = 10;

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

export const remarkFold = () => (tree: Root) => codeBlocks(tree).forEach(foldBlock);

/** Marks the folded lines, and the block that has them, for `Code` in `components/code.tsx`. */
export const foldTransformer: Transformer = {
  name: "cropskit:fold",
  code() {
    const meta = metaOf(this.options);
    const [, folded = ""] = /\bfold="([\d,]+)"/.exec(meta) ?? [];
    const isLongType = isSignature({ meta }) && this.lines.length >= LONG;
    if (folded === "" && !isLongType) return;
    const numbers = new Set(folded.split(",").map(Number));
    for (const [index, line] of this.lines.entries())
      if (isLongType ? index > 0 : numbers.has(index + 1)) this.addClassToHast(line, "folded");
    this.pre.properties["data-folds"] = isLongType ? "type" : "lines";
  },
};

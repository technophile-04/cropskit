/** The checks on wording that need no judgement. The rest is in `perfect-docs/style.md`. */
import { existsSync, globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Root } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { SKIP, visitParents } from "unist-util-visit-parents";
import { type Page, parsePage } from "./site.ts";

type Text = Pick<Page, "file" | "source">;

const markdown = unified().use(remarkParse).use(remarkGfm);

const DASH = "—";

/** The same text with as many spaces where code is, and where a table cell holds nothing but a dash. */
function withoutCode(source: string, tree: Root): string {
  let text = source;
  visitParents(tree, ["code", "inlineCode", "tableCell"], (node) => {
    const [start, end] = [node.position?.start.offset ?? 0, node.position?.end.offset ?? 0];
    const inner = source.slice(start, end);
    if (node.type === "tableCell" && inner.replaceAll(/[|\s]/g, "") !== DASH) return undefined;
    text = text.slice(0, start) + inner.replaceAll(DASH, " ") + text.slice(end);
    return SKIP;
  });
  return text;
}

const dashesIn = ({ file, source }: Text): string[] =>
  source
    .split("\n")
    .flatMap((line, index) =>
      line.includes(DASH)
        ? [`${file}:${index + 1} has an em dash. Use a comma, a period or parentheses`]
        : [],
    );

/** No em dash in what the site and the README say. */
export function checkProse(root: string, pages: readonly Page[]): string[] {
  const read = (file: string): Text => ({ file, source: readFileSync(join(root, file), "utf8") });
  const readme = existsSync(join(root, "README.md")) ? [read("README.md")] : [];
  return [
    ...pages.map(({ file, source }) => ({ file, source: withoutCode(source, parsePage(source)) })),
    ...readme.map(({ file, source }) => ({
      file,
      source: withoutCode(source, markdown.parse(source)),
    })),
    ...globSync("apps/web/src/**/*.{ts,tsx,css}", { cwd: root }).toSorted().map(read),
  ].flatMap(dashesIn);
}

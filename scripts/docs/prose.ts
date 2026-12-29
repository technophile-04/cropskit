/** The checks on wording that need no judgement. The rest is in `perfect-docs/style.md`. */
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Root } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { SKIP, visitParents } from "unist-util-visit-parents";
import { type Page, parsePage } from "./site.ts";
import { CODE_ELEMENTS, type SourceFile } from "./source.ts";

const markdown = unified().use(remarkParse).use(remarkGfm);

/** The character, and each way to write it in HTML or in a string. */
const DASH = "(?:—|&(?:mdash|#0*8212|#x0*2014);|\\\\u\\{?2014\\}?)";
const hasDash = (text: string): boolean => new RegExp(DASH, "i").test(text);
/** An empty cell shows a lone dash, in Markdown between pipes and in JavaScript as a string. */
const isEmptyCell = (text: string): boolean =>
  new RegExp(`^[|\\s]*${DASH}[|\\s]*$`, "i").test(text);

const names = [...CODE_ELEMENTS].join("|");
const NOT_PROSE = [
  // Comments, in HTML and in MDX.
  /<!--[\s\S]*?-->|\{\s*\/\*[\s\S]*?\*\/\s*\}/g,
  new RegExp(`<(${names})\\b[^>]*>[\\s\\S]*?</\\1>`, "g"),
  new RegExp(`<(t[dh])\\b[^>]*>\\s*${DASH}\\s*</\\1>`, "gi"),
];

/** As many spaces, on as many lines. */
const blank = (text: string): string => text.replaceAll(/[^\n]/g, " ");

/** The same text with spaces where code, comments and empty table cells are. */
function proseOf(source: string, tree: Root): string {
  let text = source;
  // Code first: what looks like a tag or a comment in there is none.
  visitParents(tree, ["code", "inlineCode", "tableCell"], (node) => {
    const [start, end] = [node.position?.start.offset ?? 0, node.position?.end.offset ?? 0];
    const inner = source.slice(start, end);
    if (node.type === "tableCell" && !isEmptyCell(inner)) return undefined;
    text = text.slice(0, start) + blank(inner) + text.slice(end);
    return SKIP;
  });
  return NOT_PROSE.reduce((rest, pattern) => rest.replaceAll(pattern, blank), text);
}

type Line = { file: string; line: number; text: string };

const linesOf = (file: string, text: string, first = 1): Line[] =>
  text.split("\n").map((line, index) => ({ file, line: first + index, text: line }));

/** Markdown outside of the site that people read, on GitHub and npm. */
const DOCUMENTS = ["README.md", "CHANGELOG.md", "CONTRIBUTING.md", "packages/*/README.md"];

/** No em dash in what the site and these documents say. */
export function checkProse(
  root: string,
  pages: readonly Page[],
  sources: readonly SourceFile[],
): string[] {
  const documents = globSync(DOCUMENTS, { cwd: root }).map((file) => ({
    file,
    source: readFileSync(join(root, file), "utf8"),
  }));
  const lines = [
    ...pages.flatMap(({ file, source }) => linesOf(file, proseOf(source, parsePage(source)))),
    ...documents.flatMap(({ file, source }) =>
      linesOf(file, proseOf(source, markdown.parse(source))),
    ),
    ...sources.flatMap(({ file, runs }) =>
      runs
        .filter(({ text, isCode, isCell }) => !isCode && !(isCell && isEmptyCell(text)))
        .flatMap(({ parts }) => parts.flatMap(({ raw, line }) => linesOf(file, raw, line))),
    ),
  ];
  return lines
    .filter(({ text }) => hasDash(text))
    .map(
      ({ file, line }) =>
        `${file}:${line} has an em dash. Use a comma, a period or parentheses instead`,
    );
}

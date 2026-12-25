/**
 * Takes out of Markdown's code blocks what is only there for the site to render: folds, `[!code …]`
 * marks and Twoslash's flags, cuts and queries. The code that they are about stays, all of it. So
 * does what a reader of the site sees too: the names of files, and Twoslash's messages.
 */
import { isSignature } from "../../../../scripts/docs/blocks";
import { isTwoslash } from "./code-blocks";

const FOLD = /^\s*\/\/ \[!(?:end)?fold\]\s*$/;

/** Lines that Twoslash takes for a notation, and nothing else. */
const TWOSLASH = [
  /^\s*\/\/\s?@(?!(?:filename|log|warn|error|annotate)\b)\w+(?::\s?.+)?\s*$/,
  /^\s*\/\/\s?---cut(?:-before|-after|-start|-end)?---\s*$/,
  /^\s*\/\/\s*\^(?:\?|\||\^+)(?: .*)?$/,
];

const MARK = /\s*\[!code [^\]]+\]/g;
/** What is left of a comment that held nothing but a mark. */
const EMPTY_COMMENT = /\s*(?:\{\/\*\s*\*\/\}|\/\*\s*\*\/|<!--\s*-->|\/\/|#)\s*$/;

type Block = { language: string; meta: string };

function stripLine(line: string, block: Block): string | undefined {
  if (FOLD.test(line)) return undefined;
  if (isTwoslash(block) && TWOSLASH.some((notation) => notation.test(line))) return undefined;
  const unmarked = line.replaceAll(MARK, "");
  if (unmarked === line) return line;
  const stripped = unmarked.replace(EMPTY_COMMENT, "");
  return stripped.trim() === "" ? undefined : stripped;
}

/** The text without its notations. A `signature` is shown word for word, so it is left alone. */
export function stripNotations(markdown: string): string {
  let open: { mark: string; block: Block } | undefined;
  const lines: string[] = [];
  for (const line of markdown.split("\n")) {
    const [, mark = "", info = ""] = /^\s*(`{3,}|~{3,})(.*)$/.exec(line) ?? [];
    if (open === undefined) {
      const [, language = "", meta = ""] = /^(\S*)(.*)$/.exec(info.trimStart()) ?? [];
      if (mark !== "") open = { mark, block: { language, meta } };
      lines.push(line);
    } else if (mark.startsWith(open.mark) && info.trim() === "") {
      open = undefined;
      lines.push(line);
    } else {
      const stripped = isSignature(open.block) ? line : stripLine(line, open.block);
      if (stripped !== undefined) lines.push(stripped);
    }
  }
  return lines.join("\n");
}

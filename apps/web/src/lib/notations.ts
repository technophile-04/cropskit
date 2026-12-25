/**
 * Takes out of Markdown's code blocks what is only there for the site to render: folds, `[!code …]`
 * marks and Twoslash's flags, cuts and queries. The code that they are about stays, all of it.
 */

/** Lines that are a notation and nothing else. */
const OWN_LINE = [
  /^\s*\/\/ \[!(?:end)?fold\]$/,
  // From here on, what Twoslash itself takes for a notation.
  /^\/\/\s?@\w+(?::\s?.+)?$/,
  /^\s*\/\/\s?---cut(?:-before|-after|-start|-end)?---\s*$/,
  /^\s*\/\/\s*\^(?:\?|\||\^+)(?: .*)?$/,
];

const MARK = /\s*\[!code [^\]]+\]/g;
/** What is left of a comment that held nothing but a mark. */
const EMPTY_COMMENT = /\s*(?:\{\/\*\s*\*\/\}|\/\*\s*\*\/|<!--\s*-->|\/\/|#)\s*$/;

function stripLine(line: string, isTypeScript: boolean): string | undefined {
  if (isTypeScript && OWN_LINE.some((notation) => notation.test(line))) return undefined;
  const unmarked = line.replaceAll(MARK, "");
  if (unmarked === line) return line;
  const stripped = unmarked.replace(EMPTY_COMMENT, "");
  return stripped.trim() === "" ? undefined : stripped;
}

/** The text without its notations. A `signature` is shown word for word, so it is left alone. */
export function stripNotations(markdown: string): string {
  let fence: { mark: string; isTypeScript: boolean; isSignature: boolean } | undefined;
  const lines: string[] = [];
  for (const line of markdown.split("\n")) {
    const [, mark = "", info = ""] = /^\s*(`{3,}|~{3,})(.*)$/.exec(line) ?? [];
    if (fence === undefined) {
      if (mark !== "")
        fence = {
          mark,
          isTypeScript: /^tsx?\b/.test(info),
          isSignature: /\bsignature\b/.test(info),
        };
      lines.push(line);
    } else if (mark.startsWith(fence.mark) && info.trim() === "") {
      fence = undefined;
      lines.push(line);
    } else {
      const stripped = fence.isSignature ? line : stripLine(line, fence.isTypeScript);
      if (stripped !== undefined) lines.push(stripped);
    }
  }
  return lines.join("\n");
}

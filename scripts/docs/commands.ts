/** Finds what a text says that the CLI can do. */
import { isExample } from "./blocks.ts";
import type { Page } from "./site.ts";
import type { SourceFile } from "./source.ts";

/** The CLI by either name, after what makes sure that a command follows. */
const CLI =
  /(^\s*|\$ |\b(?:npx|bunx|dlx|exec) )?(?:(?<![\w/@-])cropskit|@cropskit\/cli(?:@[\w.-]+)?)(?= )/gm;
/** Up to where a shell or a sentence ends it. A placeholder such as `<adapter|ui>` is part of it. */
const REST = /^(?:<[^<>\n]*>|(?![.,:;)!?]+(?:\s|$))[^`\n|;&])*/;
const WORD = /^[a-z][\w-]*$/;

/**
 * Every command and flag in `text`, such as `dev fund` and `--json`. In prose, "cropskit keeps" is no
 * command, so there a word counts if the CLI has it, or if a flag follows.
 */
function commandsIn(text: string, isCode: boolean, verbs: ReadonlySet<string>): string[] {
  const starts = [...text.matchAll(CLI)];
  return starts.flatMap(({ 0: name, 1: prefix = "", index }, at) => {
    const end = starts[at + 1]?.index ?? text.length;
    const [rest = ""] = REST.exec(text.slice(index + name.length, end)) ?? [];
    const [verb = "", next = "", after = ""] = rest.trim().split(/\s+/);
    const isCommand =
      isCode ||
      prefix.trim() !== "" ||
      verbs.has(verb) ||
      [verb, next, after].some((word) => word.startsWith("--"));
    if (!isCommand) return [];
    // `cropskit dev` alone stands for all of its commands, and so does `cropskit dev <command>`.
    const isWhole = verb !== "dev" || WORD.test(next) || next.startsWith("--");
    const command = verb === "dev" ? `dev ${next}` : verb;
    const flags = rest.match(/(?<![\w-])--[a-z][\w-]*/g) ?? [];
    return [...(WORD.test(verb) && isWhole ? [command] : []), ...flags];
  });
}

export const commandsOfPage = (page: Page, verbs: ReadonlySet<string>): string[] => [
  ...commandsIn(page.source, false, verbs),
  ...[
    ...page.blocks.filter((block) => !isExample(block)).map(({ code }) => code),
    ...page.mentions.map(({ text }) => text),
    ...page.entries.map(({ name }) => name),
  ].flatMap((code) => commandsIn(code.replaceAll("\\\n", " "), true, verbs)),
];

export const commandsOfSource = ({ runs }: SourceFile, verbs: ReadonlySet<string>): string[] =>
  runs.flatMap(({ text, isCode }) => commandsIn(text, isCode, verbs));

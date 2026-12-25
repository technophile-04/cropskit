/** Checks that Reference has everything the packages offer, and nothing that they do not. */
import { spawnSync } from "node:child_process";
import { existsSync, globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isSignature } from "./blocks.ts";
import type { Page } from "./site.ts";

const packageOf = (specifier: string): string => specifier.split("/").slice(0, 2).join("/");

/** Each export has one entry, on the page of an entry point that has it, with its signature. */
export function checkCoverage(
  pages: readonly Page[],
  exported: ReadonlyMap<string, readonly string[]>,
): string[] {
  const problems: string[] = [];
  const documented = new Map<string, string[]>();
  for (const page of pages) {
    const { file, specifier } = page;
    if (specifier === undefined) continue;
    const names = exported.get(specifier);
    if (!names) {
      problems.push(`${file}:1 ${specifier} is not an entry point of a package`);
      continue;
    }
    for (const { name, id, line } of page.entries) {
      const at = `${file}:${line}`;
      if (!names.includes(name)) problems.push(`${at} ${specifier} does not export \`${name}\``);
      if (id !== name) problems.push(`${at} the anchor of \`${name}\` has to be [#${name}]`);
      if (!page.blocks.some((block) => block.entry === name && isSignature(block)))
        problems.push(`${at} \`${name}\` has no \`\`\`ts signature block`);
      const key = `${packageOf(specifier)} ${name}`;
      documented.set(key, [...(documented.get(key) ?? []), at]);
    }
  }
  const covered = new Set(pages.map(({ specifier }) => specifier));
  for (const [specifier, names] of exported) {
    if (!covered.has(specifier)) problems.push(`${specifier} has no page in Reference`);
    for (const name of names)
      if (!documented.has(`${packageOf(specifier)} ${name}`))
        problems.push(`\`${name}\` from ${specifier} has no entry in Reference`);
  }
  for (const [key, places] of documented)
    if (places.length > 1) problems.push(`${key} has more than one entry: ${places.join(", ")}`);
  return [...new Set(problems)];
}

/** What a package defines without exporting it, and the page that has to list all of it. */
type Vocabulary = {
  url: string;
  names: readonly string[];
  /** Finds every use of such a name in the text of a page. */
  uses: (text: string) => string[];
  /** The site's own source, where it shows such names outside of a page. */
  shownIn?: readonly Pick<Page, "file" | "source">[];
};

const read = (root: string, path: string): string => readFileSync(join(root, path), "utf8");
const matches = (text: string, pattern: RegExp): string[] => [
  ...new Set([...text.matchAll(pattern)].map(([whole, group]) => group ?? whole)),
];

const VARIABLE = /--cropskit-[a-z](?:[a-z-]*[a-z])?/g;
const CODE = /\b[DEW]_[A-Z]+(?:_[A-Z]+)*\b/g;
const COMMAND = /(?:\bcropskit|@cropskit\/cli) ((?:add|doctor|dev)\b[^`\n|]*|--\w+)/g;

function commandsIn(text: string): string[] {
  return [...text.matchAll(COMMAND)].flatMap(([, command = ""]) => {
    const [name = "", subcommand = ""] = command.trim().split(/\s+/);
    const verb = name === "dev" ? `dev ${subcommand}`.trim() : name;
    // `cropskit dev` alone stands for all of its commands.
    return [...(verb === "dev" ? [] : [verb]), ...(command.match(/--[a-z][\w-]*/g) ?? [])];
  });
}

/** The site's components, with a line break where the text of an element or a string ends. */
const componentsOf = (root: string): Pick<Page, "file" | "source">[] =>
  globSync("apps/web/src/**/*.tsx", { cwd: root })
    .toSorted()
    .map((file) => ({ file, source: read(root, file).replaceAll(/[<"'{}]/g, "\n") }));

function vocabularies(root: string): Vocabulary[] {
  const found: Vocabulary[] = [];
  if (existsSync(join(root, "packages/ui/src/styles.css")))
    found.push({
      url: "/docs/reference/ui/styles",
      names: matches(read(root, "packages/ui/src/styles.css"), VARIABLE),
      uses: (text) => matches(text, VARIABLE),
    });
  if (existsSync(join(root, "packages/cli/src/bin.ts"))) {
    const { stdout: help } = spawnSync(
      process.execPath,
      [join(root, "packages/cli/src/bin.ts"), "--help"],
      { encoding: "utf8" },
    );
    const source = globSync("packages/cli/src/**/*.ts", { cwd: root })
      .map((path) => read(root, path))
      .join("\n");
    found.push({
      url: "/docs/reference/cli",
      names: [
        ...matches(help, /^cropskit (doctor|add|dev \w+)/gm),
        ...matches(help, /--[a-z][a-z-]*/g),
      ],
      uses: commandsIn,
      shownIn: componentsOf(root),
    });
    found.push({
      url: "/docs/reference/cli",
      names: matches(source, /"([DE]_[A-Z_]+)"/g),
      uses: () => [],
    });
  }
  return found;
}

/** Style properties, commands, flags and codes: all are listed, and none is made up. */
export function checkVocabularies(root: string, pages: readonly Page[]): string[] {
  const problems = vocabularies(root).flatMap(({ url, names, uses, shownIn = [] }) => {
    const home = pages.find((page) => page.url === url);
    const missing = home
      ? names.filter((name) => !new RegExp(`${name}(?![\\w-])`).test(home.source))
      : [];
    return [
      ...(home ? [] : [`${url} is missing`]),
      ...missing.map((name) => `${home?.file} does not mention \`${name}\``),
      ...[...pages, ...shownIn].flatMap(({ file, source }) =>
        uses(source)
          .filter((name) => !names.includes(name))
          .map((name) => `${file} mentions \`${name}\`, which does not exist`),
      ),
    ];
  });
  return [...new Set([...problems, ...checkErrorCodes(root, pages)])];
}

/** Error codes: the page says word for word what the catalog says about each. */
function checkErrorCodes(root: string, pages: readonly Page[]): string[] {
  const catalog = join(root, "packages/core/docs/errors.md");
  if (!existsSync(catalog)) return [];
  const url = "/docs/reference/core/errors";
  const home = pages.find((page) => page.url === url);
  if (!home) return [`${url} is missing`];
  const known = readFileSync(catalog, "utf8")
    .split(/^## /m)
    .slice(1)
    .map((section) => {
      const [code = "", message = "", remedy = ""] = section.trim().split(/\n\n/);
      return { code, texts: [message, remedy.replace("**What to do:** ", "")] };
    });
  const names = known.map(({ code }) => code);
  const cli = globSync("packages/cli/src/**/*.ts", { cwd: root }).flatMap((path) =>
    matches(read(root, path), CODE),
  );
  const elsewhere = new Set([...names, ...cli, "W_LIVE_NETWORKS"]);
  return [
    ...known.flatMap(({ code, texts }) => {
      if (!home.entries.some(({ name, id }) => name === code && id === code))
        return [`${home.file} has no entry for \`${code}\``];
      return texts
        .filter((text) => !home.source.includes(text))
        .map((text) => `${home.file} does not say what the catalog says on ${code}: ${text}`);
    }),
    ...home.entries
      .filter(({ name }) => !names.includes(name))
      .map(({ name, line }) => `${home.file}:${line} \`${name}\` is not an error code`),
    ...pages.flatMap(({ file, source }) =>
      matches(source, CODE)
        .filter((code) => !elsewhere.has(code))
        .map((code) => `${file} mentions \`${code}\`, which does not exist`),
    ),
  ];
}

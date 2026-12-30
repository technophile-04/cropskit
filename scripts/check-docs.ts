/**
 * Checks the docs site against the packages: examples, coverage, cross-links, links, redirects and
 * prose, as `.agents/skills/perfect-docs` asks, and that each preview's demo matches its example.
 *
 * Usage: node scripts/check-docs.ts [repo root] [--urls | --fix]
 *   --urls  records the site's new pages and anchors, instead of checking
 *   --fix   links every mention of an export to its entry, instead of checking
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseDocument } from "yaml";
import { isExample } from "./docs/blocks.ts";
import { checkCoverage, checkVocabularies } from "./docs/coverage.ts";
import { checkExamples } from "./docs/examples.ts";
import { publicExports, specifiersOf } from "./docs/exports.ts";
import {
  checkCrossLinks,
  checkLinks,
  checkUrls,
  mergeUrls,
  missingLinks,
  type Redirects,
  type Urls,
} from "./docs/links.ts";
import { checkPreviews } from "./docs/previews.ts";
import { checkProse } from "./docs/prose.ts";
import { type Page, readPages, urlsOf } from "./docs/site.ts";
import { readSource } from "./docs/source.ts";

const flags = process.argv.slice(2).filter((argument) => argument.startsWith("--"));
const [given = "."] = process.argv.slice(2).filter((argument) => !argument.startsWith("--"));
const root = resolve(given);
const urlsFile = join(root, "apps/web/docs-urls.json");
const redirectsFile = join(root, "apps/web/docs-redirects.json");

const readJson = <T>(path: string, fallback: T): T =>
  existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : fallback;

/** Blocks that are explicitly not TypeScript. */
const OTHER_LANGUAGES = new Set(["sh", "npm", "json", "yaml", "text", "css", "html", "diff"]);

const checkLanguages = (pages: readonly Page[]): string[] =>
  pages.flatMap(({ blocks }) =>
    blocks
      .filter((block) => !isExample(block) && !OTHER_LANGUAGES.has(block.language))
      .map(
        ({ language, file, line }) =>
          `${file}:${line} "${language}" is not checked. Use ts or tsx, or one of ${[...OTHER_LANGUAGES].join(", ")}`,
      ),
  );

/** Only the syntax. What the keys mean is up to the tool that reads them. */
const checkYaml = (pages: readonly Page[]): string[] =>
  pages.flatMap(({ blocks }) =>
    blocks
      .filter(({ language }) => language === "yaml")
      .flatMap(({ code, file, line }) =>
        parseDocument(code, { prettyErrors: false }).errors.map(({ message, pos: [offset] }) => {
          const row = code.slice(0, offset).split("\n").length - 1;
          return `${file}:${line + row} is not valid YAML: ${message}`;
        }),
      ),
  );

/** What `apps/web/src/components/mdx.tsx` gives to a page. The build renders nothing for others. */
const COMPONENTS = new Set([
  "Aside",
  "Benchmarks",
  "Callout",
  "Card",
  "Cards",
  "ExamplePreview",
  "Tab",
  "Tabs",
]);

const checkComponents = (pages: readonly Page[]): string[] =>
  pages.flatMap(({ file, components }) =>
    components
      .filter(({ name }) => !COMPONENTS.has(name))
      .map(({ name, line }) => `${file}:${line} <${name}> is not a component of the site`),
  );

const checkIncludes = (pages: readonly Page[]): string[] =>
  pages.flatMap(({ file, missing }) =>
    missing.map(({ path, line }) => `${file}:${line} includes ${path}, which does not exist`),
  );

function check(pages: readonly Page[]): Record<string, string[]> {
  const workDir = join(root, "apps/web/.docs-check");
  mkdirSync(workDir, { recursive: true });
  const exported = publicExports(root, workDir);
  const urls = urlsOf(pages);
  const sources = readSource(root);
  return {
    examples: [
      ...checkLanguages(pages),
      ...checkYaml(pages),
      ...checkComponents(pages),
      ...checkIncludes(pages),
      ...checkExamples(root, workDir, pages, specifiersOf(exported)),
    ],
    previews: checkPreviews(root, pages),
    coverage: [...checkCoverage(pages, exported), ...checkVocabularies(root, pages, sources)],
    "cross-links": checkCrossLinks(pages),
    links: checkLinks(pages, urls),
    redirects: checkUrls(
      readJson<Urls>(urlsFile, {}),
      urls,
      readJson<Redirects>(redirectsFile, {}),
    ),
    prose: checkProse(root, pages, sources),
  };
}

function linkMentions(pages: readonly Page[]): void {
  const missing = missingLinks(pages).filter(
    ({ targets, mention }) => targets.length === 1 && mention.href === undefined,
  );
  for (const page of pages) {
    let { source } = page;
    // From the end, so that the earlier positions stay right.
    for (const { mention, targets } of missing.filter((link) => link.page === page).toReversed()) {
      const [start, end] = mention.range;
      source = `${source.slice(0, start)}[${source.slice(start, end)}](${targets[0]})${source.slice(end)}`;
    }
    if (source !== page.source) writeFileSync(join(root, page.file), source);
  }
  console.log(`Linked ${missing.length} mentions`);
}

const pages = readPages(root);
if (flags.includes("--fix")) {
  linkMentions(pages);
} else if (flags.includes("--urls")) {
  const urls = mergeUrls(readJson<Urls>(urlsFile, {}), urlsOf(pages));
  writeFileSync(urlsFile, `${JSON.stringify(urls, null, 2)}\n`);
  console.log(`Recorded ${Object.keys(urls).length} pages`);
} else {
  for (const [name, problems] of Object.entries(check(pages))) {
    console.log(`${problems.length === 0 ? "✓" : "✗"} ${name}`);
    for (const problem of problems) console.error(`  ${problem}`);
    if (problems.length > 0) process.exitCode = 1;
  }
}

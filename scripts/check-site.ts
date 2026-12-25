/**
 * Fails when a page of the built docs site is missing or cut off, or has an anchor that no record
 * keeps. The build itself reports success either way, and a page without its last scripts looks right
 * but never reacts.
 * Usage: node scripts/check-site.ts [repo root]   (part of the site's `build`)
 */
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Urls } from "./docs/links.ts";
import { readPages } from "./docs/site.ts";

const root = resolve(process.argv[2] ?? ".");
/** Where Nitro puts what the host serves as files. */
const output = join(
  root,
  "apps/web",
  process.env["VERCEL"] ? ".vercel/output/static" : ".output/public",
);

const urlsFile = "apps/web/docs-urls.json";
const recorded: Urls = existsSync(join(root, urlsFile))
  ? JSON.parse(readFileSync(join(root, urlsFile), "utf8"))
  : {};

/** The table of contents has the first on every page, and React's `useId` makes the others. */
const isGenerated = (id: string): boolean => id === "toc-title" || id.startsWith("_R_");

/**
 * The heading that `check:docs` cannot see, because a component renders it: a link to it would not
 * pass there, and nothing would ask for a redirect when it goes.
 */
function strayAnchor(url: string, html: string): string | undefined {
  if (!url.startsWith("/docs")) return undefined;
  return [...html.matchAll(/<h[1-6]\b[^>]*?\sid="([^"]+)"/g)]
    .map(([, id = ""]) => id)
    .find((id) => !isGenerated(id) && !recorded[url]?.includes(id));
}

/** What is wrong with the page at `url`, if anything. */
function problemWith(url: string): string | undefined {
  const file = join(output, url, "index.html");
  if (!existsSync(file)) return "was not built";
  const html = readFileSync(file, "utf8");
  if (!html.trimEnd().endsWith("</html>")) return `is cut off after ${html.length} characters`;
  const scripts = [...html.matchAll(/<script type="module"[^>]* src="([^"]+)"/g)];
  if (scripts.length === 0) return "has no script to hydrate it";
  const lost = scripts.map(([, src = ""]) => src).find((src) => !existsSync(join(output, src)));
  if (lost !== undefined) return `loads ${lost}, which was not built`;
  const stray = strayAnchor(url, html);
  return stray === undefined
    ? undefined
    : `renders a heading #${stray} that is not in ${urlsFile}. Write it in the page, or drop its id`;
}

const urls = ["/", ...readPages(root).map(({ url }) => url)];
const problems = urls.flatMap((url) => {
  const problem = problemWith(url);
  return problem === undefined ? [] : [`${url} ${problem}`];
});
for (const problem of problems) console.error(`✗ ${problem}`);
if (problems.length > 0) process.exitCode = 1;
else console.log(`✓ ${urls.length} pages are whole`);

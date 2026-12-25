/**
 * Fails when a page of the built docs site is missing or cut off. The build itself reports success
 * either way, and a page without its last scripts looks right but never reacts.
 * Usage: node scripts/check-site.ts [repo root]   (part of the site's `build`)
 */
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { readPages } from "./docs/site.ts";

const root = resolve(process.argv[2] ?? ".");
/** Where Nitro puts what the host serves as files. */
const output = join(
  root,
  "apps/web",
  process.env["VERCEL"] ? ".vercel/output/static" : ".output/public",
);

/** What is wrong with the page at `url`, if anything. */
function problemWith(url: string): string | undefined {
  const file = join(output, url, "index.html");
  if (!existsSync(file)) return "was not built";
  const html = readFileSync(file, "utf8");
  if (!html.trimEnd().endsWith("</html>")) return `is cut off after ${html.length} characters`;
  const scripts = [...html.matchAll(/<script type="module"[^>]* src="([^"]+)"/g)];
  if (scripts.length === 0) return "has no script to hydrate it";
  const lost = scripts.map(([, src = ""]) => src).find((src) => !existsSync(join(output, src)));
  return lost === undefined ? undefined : `loads ${lost}, which was not built`;
}

const urls = ["/", ...readPages(root).map(({ url }) => url)];
const problems = urls.flatMap((url) => {
  const problem = problemWith(url);
  return problem === undefined ? [] : [`${url} ${problem}`];
});
for (const problem of problems) console.error(`✗ ${problem}`);
if (problems.length > 0) process.exitCode = 1;
else console.log(`✓ ${urls.length} pages are whole`);

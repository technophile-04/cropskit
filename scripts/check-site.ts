/**
 * Fails when a page of the built docs site is missing or cut off, or has an anchor that no record
 * keeps. The build itself reports success either way, and a page without its last scripts looks right
 * but never reacts. On Vercel, it also fails when its routes would hide the Markdown of a page.
 * Usage: node scripts/check-site.ts [repo root]   (part of the site's `build`)
 */
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Urls } from "./docs/links.ts";
import { type Page, readPages } from "./docs/site.ts";

const root = resolve(process.argv[2] ?? ".");
/** Where Nitro puts what the host serves as files. */
const output = join(
  root,
  "apps/web",
  process.env["VERCEL"] ? ".vercel/output/static" : ".output/public",
);

const urlsFile = "apps/web/docs-urls.json";

/** The table of contents has the first on every page, and React's `useId` makes the others. */
const isGenerated = (id: string): boolean => id === "toc-title" || id.startsWith("_R_");

/** What is wrong with the page at `url` as a file, if anything. */
function brokenPage(url: string, html: string | undefined): string | undefined {
  if (html === undefined) return `${url} was not built`;
  if (!html.trimEnd().endsWith("</html>"))
    return `${url} is cut off after ${html.length} characters`;
  const scripts = [...html.matchAll(/<script type="module"[^>]* src="([^"]+)"/g)];
  if (scripts.length === 0) return `${url} has no script to hydrate it`;
  const lost = scripts.map(([, src = ""]) => src).find((src) => !existsSync(join(output, src)));
  return lost === undefined ? undefined : `${url} loads ${lost}, which was not built`;
}

/**
 * The anchors of a page as a browser gets them. `check:docs` reads the source alone: it cannot see a
 * heading that a component renders, or that one went missing on the way.
 */
function anchorProblems({ url, headings }: Page, html: string, recorded: Urls): string[] {
  const visible = html.replaceAll(/<!--[\s\S]*?-->/g, "");
  const rendered = [...visible.matchAll(/<h[1-6]\b[^>]*?\sid="([^"]+)"/g)]
    .map(([, id = ""]) => id)
    .filter((id) => !isGenerated(id));
  const written = headings.flatMap(({ id }) => id ?? []);
  const repeated = rendered.filter((id, index) => rendered.indexOf(id) !== index);
  return [
    ...rendered
      .filter((id) => !recorded[url]?.includes(id))
      .map(
        (id) =>
          `${url} renders a heading #${id} that is not in ${urlsFile}. Write it in the page, or drop its id`,
      ),
    ...repeated.map((id) => `${url} renders more than one heading #${id}`),
    ...written
      .filter((id) => !rendered.includes(id))
      .map((id) => `${url} does not render its heading #${id}`),
  ];
}

function checkSite(recorded: Urls): string[] {
  return [undefined, ...pages].flatMap((page) => {
    const url = page?.url ?? "/";
    const file = join(output, url, "index.html");
    const html = existsSync(file) ? readFileSync(file, "utf8") : undefined;
    const broken = brokenPage(url, html);
    if (broken !== undefined) return [broken];
    return page && html !== undefined ? [...new Set(anchorProblems(page, html, recorded))] : [];
  });
}

type Route = { handle?: string; has?: { key?: string }[]; dest?: string };

/**
 * Vercel serves the built pages without asking our server, so a client that wants Markdown gets HTML
 * unless a route sends it on first. No test sees that, because only Vercel reads these routes.
 */
function negotiationProblems(): string[] {
  const { routes }: { routes: Route[] } = JSON.parse(
    readFileSync(join(output, "../config.json"), "utf8"),
  );
  const negotiates = routes.findIndex(
    ({ has, dest }) => dest !== undefined && has?.some(({ key }) => key === "accept"),
  );
  const files = routes.findIndex(({ handle }) => handle === "filesystem");
  return negotiates !== -1 && negotiates < files
    ? []
    : [
        "Vercel finds the built pages before the route that negotiates Markdown. Put it first in `vercel.config.routes`",
      ];
}

const pages = readPages(root);
const problems = existsSync(join(root, urlsFile))
  ? [
      ...checkSite(JSON.parse(readFileSync(join(root, urlsFile), "utf8"))),
      ...(process.env["VERCEL"] ? negotiationProblems() : []),
    ]
  : [`${urlsFile} is missing. Restore it, or run \`pnpm docs:urls\``];
for (const problem of problems) console.error(`✗ ${problem}`);
if (problems.length > 0) process.exitCode = 1;
else console.log(`✓ ${pages.length + 1} pages are whole`);

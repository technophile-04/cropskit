/**
 * Fails when a page of the built docs site is missing or cut off, or has an anchor that no record
 * keeps. The build itself reports success either way, and a page without its last scripts looks right
 * but never reacts. On Vercel, it also fails when its routes would hide the Markdown of a page.
 * Usage: node scripts/check-site.ts [repo root]   (part of the site's `build`)
 */
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { markdownRoute } from "../apps/web/src/lib/agent-routes.ts";
import { preferredTwin } from "../apps/web/src/lib/markdown-twin.ts";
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

type Route = {
  src?: string;
  has?: { type: string; key: string; value: string }[];
  dest?: string;
  handle?: string;
};

const PATHS = [
  "/",
  "/docs",
  "/docs/learn/architecture",
  "/docs/learn/architecture/",
  "/docs.md",
  "/docs/learn/architecture.md",
  "/docs/learn/architecture.md/",
  "/llms.txt",
  "/lab",
];
const ACCEPTS = [
  "text/markdown",
  "Text/Markdown",
  "text/x-markdown",
  "text/markdown, text/html, */*",
  "text/html;q=0, text/markdown;q=0.5, */*;q=1",
  "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "application/json, text/plain, */*",
  "text/plain",
  "*/*",
];

/** Whether Vercel asks our server about a request before it looks for a file. */
function asksServer(routes: readonly Route[], path: string, accept: string): boolean {
  const files = routes.findIndex(({ handle }) => handle === "filesystem");
  return routes
    .slice(0, files)
    .some(
      ({ src, has = [], dest }) =>
        dest === markdownRoute.dest &&
        new RegExp(src ?? "").test(path) &&
        has.every(
          ({ key, value }) => key === "accept" && new RegExp(`^(?:${value})$`).test(accept),
        ),
    );
}

/**
 * Vercel sends a built page without asking our server, so its routes have to pick out the clients that
 * our server would answer with Markdown. No test of the site sees that, because only Vercel reads them.
 */
function negotiationProblems(): string[] {
  const { routes }: { routes: Route[] } = JSON.parse(
    readFileSync(join(output, "../config.json"), "utf8"),
  );
  return PATHS.flatMap((path) =>
    ACCEPTS.flatMap((accept) => {
      const request = new Request(new URL(path, "https://localhost"), { headers: { accept } });
      const wanted = preferredTwin(request) !== undefined;
      if (asksServer(routes, path, accept) === wanted) return [];
      const source = wanted ? "its files" : "our server";
      return `Vercel answers ${path} to an Accept of \`${accept}\` from ${source}. Fix \`markdownRoute\` in apps/web/src/lib/agent-routes.ts`;
    }),
  );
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

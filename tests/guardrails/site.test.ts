import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { expect, test } from "vite-plus/test";
import { markdownRoute } from "../../apps/web/src/lib/agent-routes.ts";
import { sitemapOf } from "../../apps/web/src/lib/sitemap.ts";
import { scratchDir } from "./scratch.ts";

const script = resolve(import.meta.dirname, "../../scripts/check-site.ts");

/** A page as the build writes it. */
const PAGE = `<!DOCTYPE html><html><body><p>Hi</p><script type="module" async="" src="/assets/index.js"></script></body></html>`;

type Options = {
  env?: Record<string, string>;
  /** The anchors on record, or `null` if there is no record. */
  urls?: Record<string, string[]> | null;
  /** The headings in the source of each page. */
  source?: string;
  /** The routes of a build for Vercel. */
  routes?: readonly object[];
};

const pageWith = (headings: string): string => PAGE.replace("<p>Hi</p>", headings);

/** What Nitro writes for Vercel. */
const HEADERS = { src: "^/docs$", headers: { Vary: "Accept" }, continue: true };
const FILES = { handle: "filesystem" };

/** Checks a site whose build wrote these docs pages, or for `undefined` left one out. */
function check(
  pages: Record<string, string | undefined>,
  { env = {}, urls = {}, source = "", routes = [markdownRoute, HEADERS, FILES] }: Options = {},
) {
  const output = env["VERCEL"] ? "apps/web/.vercel/output/static" : "apps/web/.output/public";
  const files: Record<string, string> = {
    ...(urls && { "apps/web/docs-urls.json": JSON.stringify(urls) }),
    "apps/web/.vercel/output/config.json": JSON.stringify({ version: 3, routes }),
    [`${output}/assets/index.js`]: "",
    [`${output}/index.html`]: PAGE,
  };
  for (const [name, html] of Object.entries(pages)) {
    files[`apps/web/content/docs/learn/${name}.mdx`] = `---\ntitle: ${name}\n---\n\n${source}`;
    if (html !== undefined) files[`${output}/docs/learn/${name}/index.html`] = html;
  }
  const { status, stdout, stderr } = spawnSync(process.execPath, [script, scratchDir(files)], {
    encoding: "utf8",
    env: { ...process.env, VERCEL: "", ...env },
  });
  return { status, lines: (stdout + stderr).trim().split("\n") };
}

// On Vercel, Nitro writes somewhere else.
test.each([{}, { VERCEL: "1" }])("passes a site whose pages are whole (%o)", (env) => {
  expect(check({ greeting: PAGE }, { env })).toEqual({ status: 0, lines: ["✓ 2 pages are whole"] });
});

// Vercel sends a built page to whoever asks, unless a route before its files says otherwise.
const whenAccept = (value: string) => [{ type: "header", key: "accept", value }];
test.each([
  ["is missing", [HEADERS, FILES], "/ to an Accept of `text/markdown`"],
  ["comes too late", [HEADERS, FILES, markdownRoute], "/ to an Accept of `text/markdown`"],
  ["leaves pages out", [{ ...markdownRoute, src: "^/$" }, FILES], "/docs to an Accept of"],
  [
    "reads the case of a media type",
    [{ ...markdownRoute, has: whenAccept(".*text/(?:markdown|x-markdown).*") }, FILES],
    "/ to an Accept of `Text/Markdown`",
  ],
  [
    "takes plain text for Markdown",
    [{ ...markdownRoute, has: whenAccept("(?i:.*text/(?:plain|markdown|x-markdown).*)") }, FILES],
    "/ to an Accept of `application/json, text/plain, */*`",
  ],
  [
    "leads to a file",
    [{ ...markdownRoute, dest: "/index.html" }, FILES],
    "/ to an Accept of `text/markdown`",
  ],
  [
    "takes files for pages",
    [{ ...markdownRoute, src: "^/.*$" }, FILES],
    "/docs.md to an Accept of `text/markdown`",
  ],
])("fails for a Vercel build whose route to Markdown %s", (_, routes, problem) => {
  const { status, lines } = check({ greeting: PAGE }, { env: { VERCEL: "1" }, routes });
  expect(status).toBe(1);
  expect(lines[0]).toContain(`✗ Vercel answers ${problem}`);
});

test("a sitemap stays XML, whatever is in an address", () => {
  expect(sitemapOf(["/docs/a&b<c>"])).toContain(
    "<url><loc>https://cropskit.vercel.app/docs/a&amp;b&lt;c&gt;</loc></url>",
  );
});

test("fails for every page that is missing or cannot hydrate", () => {
  const pages = {
    cut: PAGE.slice(0, 60),
    empty: "",
    gone: undefined,
    scriptless: "<html><body><p>Hi</p></body></html>",
    stale: PAGE.replace("index.js", "old.js"),
    whole: PAGE,
  };
  expect(check(pages)).toEqual({
    status: 1,
    lines: [
      "✗ /docs/learn/cut is cut off after 60 characters",
      "✗ /docs/learn/empty is cut off after 0 characters",
      "✗ /docs/learn/gone was not built",
      "✗ /docs/learn/scriptless has no script to hydrate it",
      "✗ /docs/learn/stale loads /assets/old.js, which was not built",
    ],
  });
});

test("fails for a heading whose anchor is not on record, wherever the build got it from", () => {
  // What a component, the table of contents and React's `useId` render, next to a page's own.
  const headings = `<h2 class="a" id="greeting">Greeting</h2>
<h3 id="toc-title">On this page</h3><h3 id="_R_2ckqqj6H1_">Size</h3><h2
 id="from-a-component">More</h2><p id="note">Not a heading</p><h2>No anchor</h2>`;
  const page = pageWith(headings);
  const urls = { "/docs/learn/hello": ["greeting"], "/docs/learn/other": ["from-a-component"] };
  expect(check({ hello: page, other: PAGE }, { urls })).toEqual({
    status: 1,
    lines: [
      "✗ /docs/learn/hello renders a heading #from-a-component that is not in apps/web/docs-urls.json. Write it in the page, or drop its id",
    ],
  });
});

test("fails without a record of the anchors", () => {
  expect(check({ greeting: PAGE }, { urls: null })).toEqual({
    status: 1,
    lines: ["✗ apps/web/docs-urls.json is missing. Restore it, or run `pnpm docs:urls`"],
  });
});

test("fails for a heading that a page renders twice, or not at all", () => {
  const urls = { "/docs/learn/hello": ["greeting", "waving", "gone"] };
  const source = "## Greeting [#greeting]\n\n## Waving [#waving]\n";
  const both = pageWith('<h2 id="greeting">Greeting</h2><h2 id="waving">Waving</h2>');
  // An anchor that is only on record has moved, and `check:docs` asks for its redirect.
  expect(check({ hello: both }, { urls, source }).status).toBe(0);
  const twice = pageWith(
    '<h2 id="greeting">Greeting</h2><!-- <h2 id="waving">Waving</h2> --><h3 id="greeting">Hi</h3>',
  );
  expect(check({ hello: twice }, { urls, source })).toEqual({
    status: 1,
    lines: [
      "✗ /docs/learn/hello renders more than one heading #greeting",
      "✗ /docs/learn/hello does not render its heading #waving",
    ],
  });
});

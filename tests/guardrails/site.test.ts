import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { expect, test } from "vite-plus/test";
import { scratchDir } from "./scratch.ts";

const script = resolve(import.meta.dirname, "../../scripts/check-site.ts");

/** A page as the build writes it. */
const PAGE = `<!DOCTYPE html><html><body><p>Hi</p><script type="module" async="" src="/assets/index.js"></script></body></html>`;

/** Checks a site whose build wrote these docs pages, or for `undefined` left one out. */
function check(pages: Record<string, string | undefined>, env: Record<string, string> = {}) {
  const output = env["VERCEL"] ? "apps/web/.vercel/output/static" : "apps/web/.output/public";
  const files = { [`${output}/assets/index.js`]: "", [`${output}/index.html`]: PAGE };
  for (const [name, html] of Object.entries(pages)) {
    files[`apps/web/content/docs/learn/${name}.mdx`] = `---\ntitle: ${name}\n---\n`;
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
  expect(check({ greeting: PAGE }, env)).toEqual({ status: 0, lines: ["✓ 2 pages are whole"] });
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

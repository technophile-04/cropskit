import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";
import { isSignature } from "../../scripts/docs/blocks.ts";
import { readPages } from "../../scripts/docs/site.ts";
import { type DocsSite, startDocsSite } from "../docs-site.ts";
import { scratchDir } from "./scratch.ts";

const repo = resolve(import.meta.dirname, "../..");
const script = join(repo, "scripts/check-docs.ts");
const DOCS = "apps/web/content/docs";

const LEARN = `---
title: Learn greeting
---

## Greeting [#greeting]

Call [\`greet()\`](/docs/reference/kit#greet) with a name.

\`\`\`ts
import { greet } from "@acme/kit";

const text: string = greet("Ada");
console.log(text);
\`\`\`
`;

const GUIDE = `---
title: Greet someone
---

Learn what a [greeting](/docs/learn/greeting#greeting) is.

\`\`\`ts title="src/name.ts"
export const name = "Ada";
\`\`\`

\`\`\`ts title="src/main.ts"
import { greet } from "@acme/kit";
import { name } from "./name";

greet(name);
\`\`\`
`;

const REFERENCE = `---
title: "@acme/kit"
package: "@acme/kit"
---

### \`greet\` [#greet]

\`\`\`ts signature
function greet(name: string, options?: Options): string;
\`\`\`

Greets by name. See [Greeting](/docs/learn/greeting#greeting).

### \`Options\` [#Options]

\`\`\`ts signature
type Options = { loud?: boolean };
\`\`\`

How to greet. See [Greeting](/docs/learn/greeting#greeting).
`;

const URLS = {
  "/docs/guides/greet": [],
  "/docs/learn/greeting": ["greeting"],
  "/docs/reference/kit": ["Options", "greet"],
};

/** A repo with one package and a docs site that passes, except for what `changes` breaks. */
function site(changes: Record<string, string> = {}): string {
  const root = scratchDir({
    "tsconfig.base.json": readFileSync(join(repo, "tsconfig.base.json"), "utf8"),
    "packages/kit/package.json": JSON.stringify({
      name: "@acme/kit",
      type: "module",
      exports: { ".": "./src/index.ts" },
    }),
    "packages/kit/src/index.ts": `export type Options = { loud?: boolean };
export function greet(name: string, options: Options = {}): string {
  return options.loud === true ? name.toUpperCase() : name;
}
`,
    [`${DOCS}/learn/greeting.mdx`]: LEARN,
    [`${DOCS}/guides/greet.mdx`]: GUIDE,
    [`${DOCS}/reference/kit.mdx`]: REFERENCE,
    "apps/web/docs-urls.json": JSON.stringify(URLS),
    ...changes,
  });
  mkdirSync(join(root, "node_modules/@acme"), { recursive: true });
  symlinkSync(join(root, "packages/kit"), join(root, "node_modules/@acme/kit"));
  symlinkSync(join(repo, "node_modules/@types"), join(root, "node_modules/@types"));
  return root;
}

function run(root: string, ...flags: string[]): { status: number | null; output: string } {
  const { status, stdout, stderr } = spawnSync(process.execPath, [script, root, ...flags], {
    encoding: "utf8",
  });
  return { status, output: stdout + stderr };
}

test("a site that is complete and true passes", () => {
  expect(run(site())).toEqual({
    status: 0,
    output: "✓ examples\n✓ previews\n✓ coverage\n✓ cross-links\n✓ links\n✓ redirects\n✓ prose\n",
  });
});

test("a signature may spell out what the source composes, and be loose on request", () => {
  const source = `const HIDDEN: unique symbol = Symbol();
type Base = { loud?: boolean };
export type Options = Base & { times?: number };
export function greet(name: string & { [HIDDEN]?: true }): string {
  return name;
}
`;
  const signature = "function greet(name: string, options?: Options): string;";
  const reference = (meta: string): string =>
    REFERENCE.replace("{ loud?: boolean }", "{ loud?: boolean; times?: number }")
      .replace(signature, "function greet(name: string): string;")
      .replace("ts signature", `ts ${meta}`);
  const changes = { "packages/kit/src/index.ts": source };
  expect(run(site({ ...changes, [page("reference/kit")]: reference("signature loose") }))).toEqual(
    expect.objectContaining({ status: 0 }),
  );
  expect(
    run(site({ ...changes, [page("reference/kit")]: reference("signature") })).output,
  ).toContain("the signature of `greet` differs");
});

const page = (name: string): string => `${DOCS}/${name}.mdx`;

describe("examples", () => {
  test.each<[string, string, string, string]>([
    [
      "a call that does not typecheck",
      page("learn/greeting"),
      LEARN.replace('greet("Ada")', "greet(7)"),
      `${page("learn/greeting")}:12 TS2345`,
    ],
    [
      "a file that imports a missing one",
      page("guides/greet"),
      GUIDE.replace("./name", "./nobody"),
      `${page("guides/greet")}:13 TS2307`,
    ],
    [
      "a language that nothing checks",
      page("learn/greeting"),
      LEARN.replace("```ts", "```js"),
      '"js" is not checked',
    ],
    [
      "a component that the site does not have",
      page("learn/greeting"),
      `${LEARN}\n<Greeting />\n`,
      `${page("learn/greeting")}:16 <Greeting> is not a component of the site`,
    ],
    [
      "two files with one title",
      page("guides/greet"),
      GUIDE.replace("src/name.ts", "src/main.ts"),
      "has this file twice",
    ],
    [
      "a signature that lost its `?`",
      page("reference/kit"),
      REFERENCE.replace("options?:", "options:"),
      `${page("reference/kit")}:9 the signature of \`greet\` differs`,
    ],
    [
      "a type that is only assignable",
      page("reference/kit"),
      REFERENCE.replace("loud?: boolean", "loud?: boolean | undefined"),
      "the signature of `Options` differs",
    ],
  ])("reports %s", (_, path, text, problem) => {
    const { status, output } = run(site({ [path]: text }));
    expect(output).toContain(problem);
    expect(output).toContain("✗ examples");
    expect(status).toBe(1);
  });
});

const include = (path: string): string => `${LEARN}\n<include lang="tsx">${path}</include>\n`;

describe("an example that is a file of the site", () => {
  const FILE = "apps/web/src/components/docs-demos/greeting.tsx";
  const files = (code: string): Record<string, string> => ({
    [page("learn/greeting")]: include("../../../src/components/docs-demos/greeting.tsx"),
    [FILE]: code,
  });

  test("passes when its code does", () => {
    const code = 'import { greet } from "@acme/kit";\n\nexport const text = greet("Ada");\n';
    expect(run(site(files(code)))).toMatchObject({ status: 0 });
  });

  test("is checked like any other, and reported where it is", () => {
    const code = 'import { greet } from "@acme/kit";\n\nexport const text = greet(7);\n';
    const { status, output } = run(site(files(code)));
    expect(output).toContain(`${FILE}:3 TS2345`);
    expect(status).toBe(1);
  });

  test("has to exist", () => {
    const { status, output } = run(site({ [page("learn/greeting")]: include("./gone.tsx") }));
    expect(output).toContain(
      `${page("learn/greeting")}:16 includes ./gone.tsx, which does not exist`,
    );
    expect(status).toBe(1);
  });
});

/** A page whose one example is around a preview, and the demo that runs there. */
const preview = (shown: string, live: string): Record<string, string> => ({
  [page("guides/greet")]: `${GUIDE}
<ExamplePreview demo="hello" title="Hello">

\`\`\`tsx
import { ConnectButton } from "@cropskit/ui";

export const Shown = () => ${shown};
\`\`\`

</ExamplePreview>
`,
  "apps/web/src/components/example-preview.tsx": `const PREVIEWS = {
  hello: {
    Demo: lazy(() => import("./docs-demos/greeting")),
    height: "",
  },
};
`,
  "apps/web/src/components/docs-demos/greeting.tsx": `import { AccountPanel, ConnectButton as Button } from "@cropskit/ui";

export default () => ${live};
`,
});

describe("previews", () => {
  test.each([
    [
      "has the same props, whatever their values",
      "<ConnectButton resolveEns />",
      "<Button resolveEns={isOn} />",
    ],
    ["keeps its dialog in the page", "<ConnectButton />", "<Button portalContainer={stage} />"],
    [
      "renders another component too",
      "<ConnectButton />",
      "<><Button /><AccountPanel showBalance /></>",
    ],
    ["renders the component through one of its own", "<ConnectButton resolveEns />", "<App />"],
  ])("accepts a demo that %s", (_, shown, live) => {
    expect(run(site(preview(shown, live))).output).toContain("✓ previews");
  });

  const place = `${page("guides/greet")}:23`;
  test.each([
    [
      "a prop that only the demo has",
      preview("<ConnectButton />", "<Button resolveEns />"),
      `${place} <ConnectButton> lacks \`resolveEns\`, which its preview "hello" has`,
    ],
    [
      "a prop that only the code has",
      preview("<ConnectButton showBalance />", "<Button />"),
      `${place} <ConnectButton> has \`showBalance\`, which its preview "hello" lacks`,
    ],
    [
      "a container that only the code has",
      preview("<ConnectButton portalContainer={section} />", "<Button />"),
      `${place} <ConnectButton> has \`portalContainer\`, which its preview "hello" lacks`,
    ],
    [
      "a demo that it cannot find",
      {
        ...preview("<ConnectButton />", "<Button />"),
        "apps/web/src/components/example-preview.tsx": "const PREVIEWS = {};\n",
      },
      `${page("guides/greet")}:21 apps/web/src/components/example-preview.tsx has no preview "hello"`,
    ],
  ])("reports %s", (_, changes, problem) => {
    const { status, output } = run(site(changes));
    expect(output).toContain(problem);
    expect(output).toContain("✗ previews");
    expect(status).toBe(1);
  });
});

describe("coverage", () => {
  test.each<[string, Record<string, string>, string]>([
    [
      "an export without an entry",
      {
        "packages/kit/src/index.ts": "export type Options = {};\nexport const greet = 1, wave = 2;",
      },
      "`wave` from @acme/kit has no entry",
    ],
    [
      "an entry without an export",
      { [page("reference/kit")]: REFERENCE.replaceAll("greet`", "wave`") },
      "@acme/kit does not export `wave`",
    ],
    [
      "an entry without its signature",
      { [page("reference/kit")]: REFERENCE.replace("ts signature\ntype", "text\ntype") },
      "`Options` has no ```ts signature",
    ],
    [
      "an anchor that is not the name",
      { [page("reference/kit")]: REFERENCE.replace("[#Options]", "[#options]") },
      "the anchor of `Options` has to be [#Options]",
    ],
    [
      "an entry point without a page",
      { [page("reference/kit")]: REFERENCE.replace('package: "@acme/kit"', "") },
      "@acme/kit has no page",
    ],
  ])("reports %s", (_, changes, problem) => {
    const { status, output } = run(site(changes));
    expect(output).toContain(problem);
    expect(output).toContain("✗ coverage");
    expect(status).toBe(1);
  });
});

describe("commands", () => {
  const cli = {
    "packages/cli/src/bin.ts":
      'console.log("cropskit doctor\\ncropskit add <kit|ui> [--dry-run]\\ncropskit dev fund --address <address>\\n  --json");',
    [page("reference/cli")]:
      "---\ntitle: CLI\n---\n\n`cropskit doctor`, `cropskit add <kit|ui> --dry-run`, `cropskit dev fund --address <address> --json`\n",
    "apps/web/docs-urls.json": JSON.stringify({ ...URLS, "/docs/reference/cli": [] }),
  };
  const illustration = (jsx: string): Record<string, string> => ({
    ...cli,
    "apps/web/src/components/terminal.tsx": `export const Terminal = () => ${jsx};\n`,
  });

  test("accepts what the CLI has, whatever the markup around it", () => {
    const jsx = `<><code title="cropskit doctor">cropskit doctor</code> --quiet
      <i>$ </i>cropskit dev fund --address 0xd8dA…6045 --json <code>cropskit dev</code>
      <p>cropskit groups wallets. Then cropskit dev, or <code>cropskit add {"<kit|ui>"} --dry-run</code></p>
      <i>$ </i>cropskit dev {name} {/* cropskit doctro --json */}</>`;
    expect(run(site(illustration(jsx))).output).toContain("✓ coverage");
  });

  test.each([
    ["a command", "<text>cropskit dev --json</text>", "`dev --json`"],
    ["a flag", "<text>cropskit doctor --quiet</text>", "`--quiet`"],
    ["a misspelled command", "<text>cropskit doctro --json</text>", "`doctro`"],
    ["a command without flags", "<p>Run <code>cropskit wallets</code></p>", "`wallets`"],
    ["a command after a prompt", "<text><tspan>$ </tspan>cropskit wallets</text>", "`wallets`"],
    ["a flag in an element", "<text>cropskit doctor <tspan>--quiet</tspan></text>", "`--quiet`"],
    ["a flag after a placeholder", "<p>cropskit add {'<kit|ui>'} --quiet</p>", "`--quiet`"],
    ["a flag after an entity", "<p>cropskit add &lt;kit&gt; --quiet</p>", "`--quiet`"],
    ["a flag on the next line", "<p>\n  cropskit doctor\n  --quiet\n</p>", "`--quiet`"],
  ])("reports %s that an illustration made up", (_, jsx, name) => {
    const { status, output } = run(site(illustration(jsx)));
    expect(output).toContain(
      `apps/web/src/components/terminal.tsx mentions ${name}, which does not exist`,
    );
    expect(output).toContain("✗ coverage");
    expect(status).toBe(1);
  });
});

describe("commands outside of components", () => {
  const cli = {
    "packages/cli/src/bin.ts": 'console.log("cropskit doctor\\ncropskit add <kit|ui>");',
    [page("reference/cli")]: "---\ntitle: CLI\n---\n\n`cropskit doctor`, `cropskit add <kit|ui>`\n",
    "apps/web/docs-urls.json": JSON.stringify({ ...URLS, "/docs/reference/cli": [] }),
  };

  test.each<[string, string, string, string]>([
    [
      "a data module",
      "apps/web/src/lib/sample.ts",
      'export const SAMPLE = { command: "npx @cropskit/cli wallets" };\n',
      "`wallets`",
    ],
    ["a page", page("guides/greet"), `${GUIDE}\nRun \`cropskit doctro\`.\n`, "`doctro`"],
    [
      "a page's code block",
      page("guides/greet"),
      `${GUIDE}\n\`\`\`sh\nnpx cropskit add <kit|ui> --quiet\n\`\`\`\n`,
      "`--quiet`",
    ],
  ])("reports one that %s made up", (_, path, text, name) => {
    const { status, output } = run(site({ ...cli, [path]: text }));
    expect(output).toContain(`${path} mentions ${name}, which does not exist`);
    expect(status).toBe(1);
  });
});

describe("cross-links", () => {
  const unlinked = LEARN.replace("[`greet()`](/docs/reference/kit#greet)", "`greet()`");

  test.each<[string, Record<string, string>, string]>([
    [
      "an export that Learn mentions without a link",
      { [page("learn/greeting")]: unlinked },
      "`greet()` has to link to /docs/reference/kit#greet",
    ],
    [
      "an entry that does not say which concept it belongs to",
      { [page("reference/kit")]: REFERENCE.replace(/How to greet\..*/, "How to greet.") },
      "`Options` links to no concept in Learn",
    ],
    [
      "a guide that relies on no concept",
      { [page("guides/greet")]: GUIDE.replace(/Learn what.*/, "") },
      "this page links to no concept in Learn",
    ],
  ])("reports %s", (_, changes, problem) => {
    const { status, output } = run(site(changes));
    expect(output).toContain(problem);
    expect(output).toContain("✗ cross-links");
    expect(status).toBe(1);
  });

  test("--fix links the mentions", () => {
    const root = site({ [page("learn/greeting")]: unlinked });
    run(root, "--fix");
    expect(readFileSync(join(root, page("learn/greeting")), "utf8")).toBe(LEARN);
  });
});

describe("prose", () => {
  const LINK = "Learn what a [greeting](/docs/learn/greeting#greeting) is.";
  const guide = (text: string): Record<string, string> => ({
    [page("guides/greet")]: GUIDE.replace(LINK, `${LINK}\n\n${text}`),
  });

  test.each<[string, Record<string, string>, string]>([
    ["a paragraph", guide("Wave first\n— then greet."), `${page("guides/greet")}:8`],
    ["a cell with more in it", guide("| a |\n| - |\n| — none |"), `${page("guides/greet")}:9`],
    [
      "a description",
      { [page("guides/greet")]: GUIDE.replace("\n---", "\ndescription: Hi — you\n---") },
      `${page("guides/greet")}:3`,
    ],
    ["the README", { "README.md": "# Kit\n\nGreets — loudly.\n" }, "README.md:3"],
    [
      "the site's source",
      { "apps/web/src/routes/index.tsx": "export const Home = () => (\n  <p>Hi — you</p>\n);\n" },
      "apps/web/src/routes/index.tsx:2",
    ],
    ["an entity", guide("Wave first &mdash; then greet."), `${page("guides/greet")}:7`],
    [
      "an entity in the site's source",
      { "apps/web/src/routes/index.tsx": "export const Home = () => <p>Hi &mdash; you</p>;\n" },
      "apps/web/src/routes/index.tsx:1",
    ],
    [
      "an attribute or string",
      {
        "apps/web/src/lib/text.ts": 'export const TITLE =\n  "Hi — you";\n',
        "apps/web/src/routes/index.tsx": 'export const Home = () => <p title="Hi — you" />;\n',
      },
      "apps/web/src/lib/text.ts:2",
    ],
  ])("reports an em dash in %s", (_, changes, place) => {
    const { status, output } = run(site(changes));
    expect(output).toContain(`${place} has an em dash`);
    expect(output).toContain("✗ prose");
    expect(status).toBe(1);
  });

  test("lets code have one, and a table cell that is empty", () => {
    const text = `Write \`a — b\` or <code>a — b</code>. \`&mdash;\` is \`<code>\` too.

\`\`\`text
a — b
\`\`\`

| a | b |
| - | - |
| — | \`—\` |
| &mdash; | b |

<table><tbody><tr><td>—</td></tr></tbody></table>
`;
    const source = `// Not shown — at all.
const DASH = /—/;
export const Row = ({ name }: { name?: string }) => (
  <tr title={name?.replace(DASH, "-")}>
    {/* Nor is this — ever. */}
    <td>—</td>
    <td>{name ?? "—"}</td>
    <td>
      <code>a — b</code>
    </td>
  </tr>
);
`;
    const changes = {
      ...guide(text),
      "README.md": `<!-- Not shown — at all. -->\n\n${text}`,
      "apps/web/src/components/row.tsx": source,
    };
    expect(run(site(changes))).toMatchObject({
      status: 0,
      output: expect.stringContaining("✓ prose"),
    });
  });
});

describe("links", () => {
  test.each<[string, string, string]>([
    ["a page that does not exist", "/docs/learn/farewell", "/docs/learn/farewell does not exist"],
    ["an anchor that does not exist", "/docs/learn/greeting#bye", "#bye does not exist"],
    ["an anchor missing on the same page", "#bye", "#bye does not exist"],
  ])("reports %s", (_, href, problem) => {
    const { status, output } = run(
      site({ [page("guides/greet")]: `${GUIDE}\n[Broken](${href})\n` }),
    );
    expect(output).toContain(problem);
    expect(output).toContain("✗ links");
    expect(status).toBe(1);
  });

  test("reports a heading without an anchor of its own", () => {
    const { output } = run(site({ [page("guides/greet")]: `${GUIDE}\n## Next\n` }));
    expect(output).toContain('"Next" needs an anchor');
  });
});

const redirects = (to: Record<string, string>) => ({
  "apps/web/docs-redirects.json": JSON.stringify(to),
});

describe("redirects", () => {
  const before = {
    ...URLS,
    "/docs/learn/hello": ["hello"],
    "/docs/learn/greeting": ["greeting", "hi"],
  };
  const recorded = { "apps/web/docs-urls.json": JSON.stringify(before) };
  const complete = {
    "/docs/learn/hello": "/docs/learn/greeting",
    "/docs/learn/greeting#hello": "/docs/learn/greeting#greeting",
    "/docs/learn/greeting#hi": "/docs/learn/greeting#greeting",
  };

  test("reports every page and anchor that is gone without a redirect", () => {
    const { status, output } = run(site(recorded));
    expect(output).toContain('add "/docs/learn/hello" to');
    expect(output).toContain('add "/docs/learn/greeting#hi" to');
    expect(status).toBe(1);
  });

  test("accepts them once each leads somewhere", () => {
    expect(run(site({ ...recorded, ...redirects(complete) })).status).toBe(0);
  });

  test("asks for the anchors of a page that moved", () => {
    const { "/docs/learn/greeting#hello": _, ...incomplete } = complete;
    const { output } = run(site({ ...recorded, ...redirects(incomplete) }));
    expect(output).toContain('add "/docs/learn/greeting#hello" to');
  });

  test("reports a redirect to nowhere", () => {
    const nowhere = redirects({ ...complete, "/docs/old": "/docs/older" });
    expect(run(site({ ...recorded, ...nowhere })).output).toContain(
      "/docs/old redirects to /docs/older, which does not exist",
    );
  });

  test("reports a page that is not on record, and --urls records it without forgetting any", () => {
    const root = site(recorded);
    writeFileSync(join(root, page("learn/waving")), "---\ntitle: Waving\n---\n\n## Wave [#wave]\n");
    expect(run(root).output).toContain("/docs/learn/waving#wave is not in apps/web/docs-urls.json");
    run(root, "--urls");
    expect(JSON.parse(readFileSync(join(root, "apps/web/docs-urls.json"), "utf8"))).toEqual({
      ...before,
      "/docs/learn/waving": ["wave"],
    });
  });
});

/** Every notation that is for the site's code blocks alone, in a page that has them all. */
const NOTATED = `---
title: Notated
---

Write \`// [!code focus]\` after a line, or wrap it in \`<ExamplePreview>\`.

<ExamplePreview title="a > b" render={() => <b>live</b>}>

\`\`\`tsx title="src/app.tsx"
// @errors: 2322
// ---cut-start---
const hidden = 1;
// ---cut-end---
// [!fold]
import { createElement } from "react";
// [!endfold]

// [!code highlight:2]
const count: string = 1; // [!code focus]
//    ^?
const view = (
  <p>
    {/* [!code focus] */}
    {count} {/* [!code ++] */}
  </p>
);
// @ts-expect-error: a real directive stays
createElement(7); // and so does a remark [!code --]
// @filename: src/other.ts
// @log: a reader sees this too
function nested() {
  // @noErrors
  // [!fold] 
  return 1;
  // [!endfold]
}
\`\`\`

</ExamplePreview>

~~~  ts notwoslash
// @noErrors is shown when Twoslash does not run
// @noErrors
const a = 1; // [!code focus]
~~~

<LivePreview wallet="hung" />

\`\`\`css
// [!fold]
.b { color: blue; }
// [!endfold]
.a { color: red; } /* [!code focus] */
\`\`\`

\`\`\`text
// @noErrors is plain text here
\`\`\`
`;

const PLAIN = `Write \`// [!code focus]\` after a line, or wrap it in \`<ExamplePreview>\`.

\`\`\`tsx title="src/app.tsx"
const hidden = 1;
import { createElement } from "react";

const count: string = 1;
const view = (
  <p>
    {count}
  </p>
);
// @ts-expect-error: a real directive stays
createElement(7); // and so does a remark
// @filename: src/other.ts
// @log: a reader sees this too
function nested() {
  return 1;
}
\`\`\`

~~~  ts notwoslash
// @noErrors is shown when Twoslash does not run
// @noErrors
const a = 1;
~~~

\`\`\`css
.b { color: blue; }
.a { color: red; }
\`\`\`

\`\`\`text
// @noErrors is plain text here
\`\`\``;

/** Two files that import each other, where one also folds lines. */
const FILES = `---
title: Files
---

\`\`\`ts title="src/name.ts"
export const name = "Ada";
\`\`\`

\`\`\`ts title="src/main.ts"
// [!fold]
import { name } from "./name";
// [!endfold]

export const greeting: string = name;
\`\`\`

\`\`\`ts notwoslash
const untyped: string = 1;
\`\`\`
`;

const BROKEN = FILES.replace("greeting: string", "greeting: number");

const fetchText = async (docs: DocsSite, path: string): Promise<string> => {
  const response = await fetch(new URL(path, docs.url));
  expect(response.status, path).toBe(200);
  return response.text();
};

describe("Markdown for agents", () => {
  let docs: DocsSite;
  let rewritten: DocsSite;
  beforeAll(async () => {
    [docs, rewritten] = await Promise.all([
      startDocsSite(".vite-guardrails"),
      startDocsSite(".vite-guardrails-rewritten", { "learn/architecture.mdx": NOTATED }),
    ]);
  }, 60_000);
  afterAll(() => Promise.all([docs.close(), rewritten.close()]));

  test("has the code and prose of a page, without what is only for the site", async () => {
    const markdown = await fetchText(rewritten, "/docs/learn/architecture.md");
    expect(markdown.replaceAll(/\n{3,}/g, "\n\n").trim()).toBe(
      `# Notated (/docs/learn/architecture)\n\n${PLAIN}`,
    );
  });

  test("leaks no preview and no notation, and has every signature word for word", async () => {
    const full = await fetchText(docs, "/llms-full.txt");
    const texts = await Promise.all(
      readPages(repo).map(async ({ url, blocks }) => ({
        url,
        signatures: blocks.filter(isSignature),
        text: await fetchText(docs, `${url}.md`),
      })),
    );
    const LEAK =
      /<\/?(?:ExamplePreview|LivePreview|include)\b|\[!(?:code|fold|endfold)\b|---cut|^\s*\/\/\s*\^[?|]|^[ \t]*\/\/ ?@(?!(?:filename|log|warn|error|annotate)\b)\w+(?::|[ \t]*$)/gm;
    const leaks = [["/llms-full.txt", full], ...texts.map(({ url, text }) => [url, text])]
      .map(([url, text = ""]) => ({ url, leaked: text.match(LEAK) }))
      .filter(({ leaked }) => leaked !== null);
    expect(leaks).toEqual([]);

    const lost = texts.flatMap(({ url, signatures, text }) =>
      signatures
        .map(({ meta, code, entry }) => ({ entry, block: `\`\`\`ts ${meta}\n${code}\n\`\`\`` }))
        .filter(({ block }) => !text.includes(block) || !full.includes(block))
        .map(({ entry }) => `${url}#${entry}`),
    );
    expect(lost).toEqual([]);
    expect(texts.flatMap(({ signatures }) => signatures)).not.toEqual([]);
    // Every page at once, which without a cache compiles every example of the site.
  }, 120_000);
});

/** The code blocks of a page's HTML as lines of text. A folded line starts with `~`. */
const linesOf = (html: string): string[][] =>
  [...html.matchAll(/<pre[^>]*>(.*?)<\/pre>/gs)].map(([, block = ""]) =>
    block
      .split(/(?=<span class="line)/)
      .filter((line) => line.startsWith("<span"))
      .map(
        (line) =>
          (line.startsWith('<span class="line folded"') ? "~" : "") +
          line
            .replaceAll(/<[^>]*>/g, "")
            .replaceAll("&quot;", '"')
            .trimEnd(),
      ),
  );

describe("types on hover", () => {
  let docs: DocsSite;
  beforeAll(async () => {
    docs = await startDocsSite(".vite-guardrails-types", {
      "learn/architecture.mdx": FILES,
      "learn/session-adapters.mdx": BROKEN,
    });
  }, 60_000);
  afterAll(() => docs.close());

  test("compile an example with its other files, and show it alone with its own folds", async () => {
    expect(linesOf(await fetchText(docs, "/docs/learn/architecture"))).toEqual([
      ['export const name = "Ada";'],
      ['~import { name } from "./name";', "", "export const greeting: string = name;"],
      ["const untyped: string = 1;"],
    ]);
  });

  test("break the page of an example that does not typecheck", async () => {
    const response = await fetch(new URL("/docs/learn/session-adapters", docs.url));
    expect(response.status).toBe(500);
    expect(await response.text()).toMatch(
      /\[2322\] src\/main\.ts:\d+ - Type 'string' is not assignable to type 'number'/,
    );
  });
});

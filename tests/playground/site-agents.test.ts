import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { BrowserContext, Page } from "playwright";
import { describe, expect, inject, test } from "vite-plus/test";
import { visit } from "./site.ts";

const site = inject("site");
/** Where the docs are public. What the site says about itself names this address. */
const PUBLIC = "https://cropskit.vercel.app";
const BROWSER = "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,*/*;q=0.8";

const get = (path: string, accept = "*/*", method = "GET"): Promise<Response> =>
  fetch(site + path, { method, headers: { accept }, redirect: "manual" });
/** Follows an address that the site publishes to the build under test. */
const follow = (url: string): Promise<Response> => {
  expect(url).toMatch(`${PUBLIC}/`);
  return get(url.slice(PUBLIC.length));
};
const typeOf = (response: Response): string | null => response.headers.get("content-type");
const variesBy = (response: Response): string[] =>
  (response.headers.get("vary") ?? "").split(",").map((name) => name.trim().toLowerCase());

describe.concurrent("what crawlers read first", () => {
  test("robots.txt welcomes AI crawlers, and says what they may do", async () => {
    const response = await get("/robots.txt");
    expect(response.status).toBe(200);
    expect(typeOf(response)).toBe("text/plain; charset=utf-8");
    const lines = (await response.text()).split("\n");
    const agents = [
      "*",
      "OAI-SearchBot",
      "Claude-SearchBot",
      "PerplexityBot",
      "GPTBot",
      "ClaudeBot",
      "Google-Extended",
    ];
    for (const agent of agents) {
      // A crawler obeys only the group that names it, so each group has all of its rules.
      const start = lines.indexOf(`User-agent: ${agent}`);
      expect(lines.slice(start, start + 3), agent).toEqual([
        `User-agent: ${agent}`,
        "Content-Signal: ai-train=yes, search=yes, ai-input=yes",
        "Allow: /",
      ]);
    }
    expect(lines).toContain(`Sitemap: ${PUBLIC}/sitemap.xml`);
  });

  test("sitemap.xml lists every page, and each one is there", async () => {
    const response = await get("/sitemap.xml");
    expect(response.status).toBe(200);
    expect(typeOf(response)).toBe("application/xml; charset=utf-8");
    const xml = await response.text();
    expect(xml).toMatch(/^<\?xml version="1\.0" encoding="UTF-8"\?>\n<urlset xmlns="http/);
    const urls = [...xml.matchAll(/<url><loc>([^<]+)<\/loc><\/url>/g)].map(([, url = ""]) => url);
    // The record of the site's pages, which also keeps the ones that have moved since.
    const file = resolve(import.meta.dirname, "../../apps/web/docs-urls.json");
    const recorded = Object.keys(JSON.parse(readFileSync(file, "utf8")));
    const pages = await Promise.all(
      recorded.map(async (path) => ((await get(path)).status === 200 ? [PUBLIC + path] : [])),
    );
    expect(urls.toSorted()).toEqual([`${PUBLIC}/`, `${PUBLIC}/lab`, ...pages.flat()].toSorted());
  });
});

describe.concurrent("the headers of a page", () => {
  test.each(["/", "/docs", "/docs/learn/architecture"])(
    "%s links to what agents read",
    async (path) => {
      const link = (await get(path, BROWSER)).headers.get("link") ?? "";
      expect(link.split(", ")).toEqual([
        '</llms.txt>; rel="describedby"; type="text/markdown"',
        '</.well-known/api-catalog>; rel="api-catalog"',
        '</.well-known/ai-catalog.json>; rel="ai-catalog"',
        '</.well-known/agent-skills/index.json>; rel="https://agentskills.io/rel/index"',
        '</docs>; rel="service-doc"',
      ]);
      for (const [, target = ""] of link.matchAll(/<([^>]+)>/g))
        expect((await get(target)).status, target).toBe(200);
    },
  );

  test("a page advertises the search in its head", async () => {
    const html = await (await get("/docs/learn/architecture", BROWSER)).text();
    const metas = [...html.matchAll(/<meta name="agent:(\w+)" content="([^"]+)"/g)];
    expect(Object.fromEntries(metas.map(([, name, content]) => [name, content]))).toEqual({
      endpoint: `${PUBLIC}/.well-known/search?q={query}`,
      method: "GET",
      instructions: expect.stringContaining("Markdown"),
      documentation: `${PUBLIC}/llms.txt`,
    });
  });
});

describe.concurrent("Markdown on request", () => {
  test.each([
    ["/", "/llms.txt", "# Docs"],
    ["/docs", "/docs.md", "# Introduction (/docs)"],
    ["/docs/learn/architecture", "/docs/learn/architecture.md", "# Architecture"],
    ["/docs/learn/architecture/", "/docs/learn/architecture.md", "# Architecture"],
  ])("%s is %s to a client that asks for it", async (path, twin, title) => {
    const markdown = await (await get(twin)).text();
    expect(markdown.startsWith(title)).toBe(true);
    for (const accept of [
      "text/markdown",
      "text/markdown, text/plain",
      "text/markdown, text/html, */*",
    ]) {
      const response = await get(path, accept);
      expect(response.status, accept).toBe(200);
      expect(typeOf(response)).toBe("text/markdown; charset=utf-8");
      expect(variesBy(response)).toContain("accept");
      expect(await response.text()).toBe(markdown);
    }
  });

  test.each(["/", "/docs", "/docs/learn/architecture"])("%s stays HTML to others", async (path) => {
    for (const accept of [BROWSER, "*/*", "text/html, text/markdown;q=0.5"]) {
      const response = await get(path, accept);
      expect(response.status, accept).toBe(200);
      expect(typeOf(response)).toBe("text/html; charset=utf-8");
      expect(variesBy(response)).toContain("accept");
      expect(await response.text()).toMatch(/^<!DOCTYPE html>/);
    }
  });

  test.each(["/llms.txt", "/llms-full.txt", "/docs.md"])(
    "%s says that it is Markdown",
    async (path) => {
      for (const accept of ["*/*", "text/markdown"])
        expect(typeOf(await get(path, accept))).toBe("text/markdown; charset=utf-8");
    },
  );

  test("a page without a Markdown twin is itself, and an unknown one is missing", async () => {
    expect(typeOf(await get("/lab", "text/markdown"))).toBe("text/html; charset=utf-8");
    expect((await get("/docs/no-such-page", "text/markdown")).status).toBe(404);
  });

  test("an old address still leads to the new one", async () => {
    const old = "/docs/guides/run-agent-and-hostile-wallet-tests";
    for (const accept of [BROWSER, "text/markdown"]) {
      const response = await get(old, accept);
      expect(response.status).toBe(301);
      expect(response.headers.get("location")).toMatch(
        /^\/docs\/guides\/test-wallet-flows(?:\.md)?$/,
      );
    }
  });
});

// On Vercel, a request that mentions Markdown goes to the server, which has none of the built files.
test("the server negotiates by itself", { timeout: 15_000 }, async ({ onTestFinished }) => {
  const entry = resolve(import.meta.dirname, "../../apps/web/.output/server/index.mjs");
  // Vitest sets `TEST`, and the server would then keep its address to itself.
  const env = { ...process.env, NODE_ENV: undefined, TEST: undefined, NO_COLOR: "1" };
  const server = spawn(process.execPath, [entry], {
    env: { ...env, HOST: "127.0.0.1", PORT: "0" },
  });
  onTestFinished(() => void server.kill());
  const address = await new Promise<string>((found, fail) => {
    server.on("exit", () => fail(new Error("The server did not start")));
    server.stdout.on("data", (chunk) => {
      const [url] = /http:\/\/[\w.]+:\d+/.exec(String(chunk)) ?? [];
      if (url !== undefined) found(url);
    });
  });
  for (const path of ["/", "/docs", "/docs/learn/architecture", "/docs/learn/architecture/"]) {
    const built = await (await get(path, "text/markdown")).text();
    const response = await fetch(address + path, { headers: { accept: "text/markdown" } });
    expect(response.status, path).toBe(200);
    expect(typeOf(response)).toBe("text/markdown; charset=utf-8");
    expect(variesBy(response)).toContain("accept");
    expect(await response.text()).toBe(built);
    const html = await fetch(address + path, {
      headers: { accept: "text/html, text/markdown;q=0.5" },
    });
    expect(typeOf(html), path).toBe("text/html; charset=utf-8");
  }
});

const search = (query: string): Promise<Response> => get(`/.well-known/search${query}`);

describe.concurrent("search for agents", () => {
  test("finds the pages that the site's own search finds", async () => {
    const response = await search("?q=wagmi");
    expect(response.status).toBe(200);
    expect(typeOf(response)).toBe("text/markdown; charset=utf-8");
    expect(response.headers.get("accept-query")).toBe("q");
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    const markdown = await response.text();
    expect(markdown).toMatch(/^# Search results\n/);

    const found: { type: string; url: string }[] = await (
      await get("/api/search?query=wagmi")
    ).json();
    const pages = found.filter(({ type }) => type === "page").map(({ url }) => PUBLIC + url);
    const links = [...markdown.matchAll(/^- \[.+?\]\((\S+?)\)/gm)].map(([, url]) => url);
    expect(links.length).toBeGreaterThan(0);
    expect(links).toEqual(pages);
  });

  test("says so when nothing matches", async () => {
    const response = await search("?q=zzqxjvkw");
    expect(response.status).toBe(200);
    const markdown = await response.text();
    expect(markdown).toMatch(/^# Search results\n/);
    expect(markdown).toContain("No page matches");
    expect(markdown).toContain(`${PUBLIC}/llms.txt`);
  });

  test.each(["", "?q=", "?q=%20"])("explains itself without a query (%j)", async (query) => {
    const response = await search(query);
    expect(response.status).toBe(200);
    const markdown = await response.text();
    expect(markdown).toMatch(/^# Search results\n/);
    expect(markdown).toContain(`${PUBLIC}/.well-known/search?q={query}`);
    expect(markdown).toContain(`(${PUBLIC}/docs/quick-start/nextjs)`);
  });
});

type Entry = {
  identifier: string;
  displayName: string;
  type: string;
  url: string;
  representativeQueries: string[];
};
type Service = { anchor: string; "service-doc": { href: string }[] };

describe.concurrent("what the site publishes about itself", () => {
  test("the skills index names each skill of the CLI, with the digest of what it serves", async () => {
    const response = await get("/.well-known/agent-skills/index.json");
    expect(response.status).toBe(200);
    expect(typeOf(response)).toBe("application/json; charset=utf-8");
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    const index = await response.json();
    expect(index.$schema).toBe("https://schemas.agentskills.io/discovery/0.2.0/schema.json");
    expect(index.skills).toEqual([
      {
        name: "migrate-rainbowkit",
        type: "skill-md",
        description: expect.stringMatching(/^Moves a React app from RainbowKit/),
        url: `${PUBLIC}/.well-known/agent-skills/migrate-rainbowkit/SKILL.md`,
        digest: expect.stringMatching(/^sha256:[0-9a-f]{64}$/),
      },
    ]);

    const [{ url, digest }] = index.skills;
    const skill = await follow(url);
    expect(skill.status).toBe(200);
    expect(typeOf(skill)).toBe("text/markdown; charset=utf-8");
    const bytes = Buffer.from(await skill.arrayBuffer());
    expect(digest).toBe(`sha256:${createHash("sha256").update(bytes).digest("hex")}`);
    const source = "../../packages/cli/skills/migrate-rainbowkit/SKILL.md";
    expect(bytes.equals(readFileSync(resolve(import.meta.dirname, source)))).toBe(true);
  });

  test("a skill that does not exist is missing", async () => {
    expect((await get("/.well-known/agent-skills/nope/SKILL.md")).status).toBe(404);
  });

  test("the API catalog describes endpoints that answer", async () => {
    const response = await get("/.well-known/api-catalog");
    expect(response.status).toBe(200);
    expect(typeOf(response)).toBe("application/linkset+json; charset=utf-8");
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    const { linkset }: { linkset: Service[] } = await response.json();
    const docs = [{ href: `${PUBLIC}/docs`, type: "text/html" }];
    const describedby = [{ href: `${PUBLIC}/llms.txt`, type: "text/markdown" }];
    expect(linkset).toEqual([
      { anchor: `${PUBLIC}/api/search`, "service-doc": docs, describedby },
      { anchor: `${PUBLIC}/.well-known/search`, "service-doc": docs, describedby },
      { anchor: `${PUBLIC}/llms.txt`, "service-doc": docs },
    ]);
    for (const { anchor } of linkset) expect((await follow(anchor)).status, anchor).toBe(200);
  });

  // RFC 9727, section 2.
  test("a HEAD request for the API catalog names the catalog", async () => {
    const response = await get("/.well-known/api-catalog", "*/*", "HEAD");
    expect(response.status).toBe(200);
    expect(response.headers.get("link")).toBe('</.well-known/api-catalog>; rel="api-catalog"');
  });

  test("the AI catalog lists resources of the type that it says", async () => {
    const response = await get("/.well-known/ai-catalog.json");
    expect(response.status).toBe(200);
    expect(typeOf(response)).toBe("application/ai-catalog+json; charset=utf-8");
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    const catalog: { specVersion: string; host: unknown; entries: Entry[] } = await response.json();
    expect(catalog.specVersion).toBe("0.9");
    expect(catalog.host).toEqual({
      displayName: "cropskit",
      identifier: "cropskit.vercel.app",
      documentationUrl: `${PUBLIC}/docs`,
    });
    expect(catalog.entries.map(({ url }) => url.slice(PUBLIC.length))).toEqual([
      "/llms.txt",
      "/.well-known/search",
      "/.well-known/agent-skills/index.json",
      "/.well-known/api-catalog",
    ]);
    for (const { identifier, displayName, type, url, representativeQueries } of catalog.entries) {
      expect(identifier).toMatch(/^urn:air:cropskit\.vercel\.app(?::[a-z0-9/-]+){1,2}$/);
      expect(displayName).not.toBe("");
      expect(representativeQueries.length).toBeGreaterThanOrEqual(2);
      expect(representativeQueries.length).toBeLessThanOrEqual(5);
      expect(typeOf(await follow(url)), url).toBe(`${type}; charset=utf-8`);
    }
  });
});

type Tool = {
  name: string;
  description: string;
  inputSchema: { required: string[] };
  outputSchema?: object;
  annotations: object;
  execute: (input: object, options?: { signal: AbortSignal }) => Promise<unknown>;
};
declare global {
  interface Window {
    agentTools?: Tool[];
  }
}

/** The two shapes of WebMCP: the current draft's, and the flat one of Chrome's trial. */
const APIS = ["toolManager", "modelContext"] as const;

/** Stands in for the browser's side of WebMCP, and keeps what the page registers. */
function offerWebMcp(api: (typeof APIS)[number]): void {
  const tools: Tool[] = [];
  window.agentTools = tools;
  const registerTool = async (
    { naturalLanguageProperties, ...tool }: Tool & { naturalLanguageProperties?: Partial<Tool> },
    { signal }: { signal?: AbortSignal } = {},
  ): Promise<void> => {
    // The draft requires these two, and Chrome's trial reads the flat ones.
    if (api === "toolManager" && !naturalLanguageProperties?.outputSchema)
      throw new TypeError("outputSchema is required");
    if (api === "modelContext" && !tool.description) throw new TypeError("description is required");
    if (tools.some(({ name }) => name === tool.name)) throw new Error("registered twice");
    const added = { ...tool, ...naturalLanguageProperties };
    tools.push(added);
    signal?.addEventListener("abort", () => tools.splice(tools.indexOf(added), 1));
  };
  Object.defineProperty(api === "toolManager" ? window : document, api, {
    value: { registerTool },
  });
}

/** Has the browser offer WebMCP before the page loads. */
const withWebMcp =
  (api: (typeof APIS)[number]) =>
  async (context: BrowserContext): Promise<void> => {
    await context.addInitScript(offerWebMcp, api);
  };

const run = (page: Page, name: string, input: object): Promise<unknown> =>
  page.evaluate(
    async ([tool, argument]) => {
      const found = window.agentTools?.find((one) => one.name === tool);
      try {
        // A caller gets JSON, whatever the tool returns.
        return JSON.parse(JSON.stringify(await found?.execute(argument)));
      } catch (error) {
        return String(error);
      }
    },
    [name, input] as const,
  );

describe.concurrent("WebMCP", () => {
  test.each(APIS)("a page offers its tools on load through %s", async (api) => {
    const cleanUps: (() => Promise<void>)[] = [];
    const { page, asked } = await visit("/", {
      onFinished: (cleanUp) => cleanUps.push(cleanUp),
      prepare: withWebMcp(api),
    });
    await page.waitForFunction(() => window.agentTools?.length === 2);
    const tools = await page.evaluate(() =>
      window.agentTools?.map(({ name, inputSchema: { required } }) => ({ name, required })),
    );
    expect(tools).toEqual([
      { name: "search_cropskit_docs", required: ["query"] },
      { name: "read_cropskit_doc", required: ["path"] },
    ]);

    expect(await run(page, "search_cropskit_docs", { query: "siwe" })).toEqual({
      results: expect.arrayContaining([
        {
          title: "Capabilities & SIWE",
          path: "/docs/learn/capabilities-and-siwe",
        },
      ]),
    });
    for (const [path, title] of [
      ["/docs/learn/capabilities-and-siwe", "# Capabilities & SIWE"],
      ["/docs/learn/capabilities-and-siwe.md#siwe-server", "# Capabilities & SIWE"],
      ["/docs", "# Introduction"],
      ["/llms.txt", "# Docs"],
    ] as const)
      expect(await run(page, "read_cropskit_doc", { path })).toEqual({
        markdown: expect.stringMatching(new RegExp(`^${title}`)),
      });
    for (const path of [
      "/lab",
      "//example.org/docs",
      "https://example.org/docs",
      "/docs/../lab",
      7,
    ])
      expect(await run(page, "read_cropskit_doc", { path })).toMatch(/must start with \/docs/);
    expect(await run(page, "read_cropskit_doc", { path: "/docs/nope" })).toMatch(/no page/i);
    expect(asked).toEqual([]);
    for (const cleanUp of cleanUps) await cleanUp();
  });

  test("a move to another page keeps one of each tool", async ({ onTestFinished }) => {
    const { page } = await visit("/", {
      onFinished: onTestFinished,
      prepare: withWebMcp("toolManager"),
    });
    await page.waitForFunction(() => window.agentTools?.length === 2);
    const footer = page.getByRole("navigation", { name: "Footer" });
    await footer.getByRole("link", { name: "Lab" }).click();
    await page.waitForURL("**/lab");
    expect(await page.evaluate(() => window.agentTools?.length)).toBe(2);
  });

  test("a browser without it asks the site for nothing", async ({ onTestFinished }) => {
    const wanted: string[] = [];
    const { asked } = await visit("/", {
      onFinished: onTestFinished,
      prepare: async (context) =>
        void context.on("request", (request) => wanted.push(new URL(request.url()).pathname)),
    });
    expect(asked).toEqual([]);
    expect(wanted.filter((path) => path.startsWith("/api/") || path.endsWith(".md"))).toEqual([]);
  });
});

import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import type { Page } from "playwright";
import { registryItemSchema, registrySchema } from "shadcn/schema";
import { describe, expect, inject, test } from "vite-plus/test";
import { workDir } from "../../scripts/work-dir.ts";
import { visit } from "./site.ts";

const site = inject("site");
/** Where the docs are public. What the site says about itself names this address. */
const PUBLIC = "https://cropskit.vercel.app";
const BROWSER = "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,*/*;q=0.8";

/** With the profile of RFC 9727, section 4.2. */
const LINKSET =
  'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"; charset=utf-8';
/** The address of a page that has moved. */
const OLD = "/docs/guides/run-agent-and-hostile-wallet-tests";
/** What Axios sends unless told otherwise. */
const AXIOS = "application/json, text/plain, */*";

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
    [
      "/docs/guides/test-apps-with-dev-wallet",
      "/docs/guides/test-apps-with-dev-wallet.md",
      "# Test Apps with Dev Wallet",
    ],
  ])("%s is %s to a client that asks for it", async (path, twin, title) => {
    const markdown = await (await get(twin)).text();
    expect(markdown.startsWith(title)).toBe(true);
    for (const accept of [
      "text/markdown",
      "text/markdown, text/plain",
      "text/markdown, text/html, */*",
      "Text/Markdown",
      // HTML is ruled out, and what `*/*` says is for the other types. RFC 9110, section 12.5.1.
      "text/html;q=0, text/markdown;q=0.5, */*;q=1",
    ]) {
      const response = await get(path, accept);
      expect(response.status, accept).toBe(200);
      expect(typeOf(response)).toBe("text/markdown; charset=utf-8");
      expect(variesBy(response)).toContain("accept");
      expect(await response.text()).toBe(markdown);
    }
  });

  test.each(["/", "/docs", "/docs/learn/architecture"])("%s stays HTML to others", async (path) => {
    for (const accept of [BROWSER, "*/*", AXIOS, "text/plain", "text/html, text/markdown;q=0.5"]) {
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
    const missing = await get("/docs/no-such-page", "text/markdown");
    expect(missing.status).toBe(404);
    expect(typeOf(missing)).toBeNull();
  });

  test("an old address still leads to the new one", async () => {
    for (const [accept, target] of [
      [BROWSER, "/docs/guides/test-wallet-flows"],
      ["text/markdown", "/docs/guides/test-wallet-flows.md"],
    ] as const) {
      const response = await get(OLD, accept);
      expect(response.status, accept).toBe(301);
      expect(response.headers.get("location")).toBe(target);
      expect(typeOf(response)).toBeNull();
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
  const moved = await fetch(address + OLD, {
    headers: { accept: "text/markdown" },
    redirect: "manual",
  });
  expect(moved.headers.get("location")).toBe("/docs/guides/test-wallet-flows.md");
});

const search = (query: string): Promise<Response> => get(`/.well-known/search${query}`);

describe.concurrent("search for agents", () => {
  test("finds the pages that the site's own search finds", async () => {
    const response = await search("?q=wagmi");
    expect(response.status).toBe(200);
    expect(typeOf(response)).toBe("text/markdown; charset=utf-8");
    // It would name the media types of a QUERY request, which this address does not take. RFC 10008.
    expect(response.headers.has("accept-query")).toBe(false);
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
    expect(typeOf(response)).toBe(LINKSET);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    const { linkset }: { linkset: Service[] } = await response.json();
    const docs = [{ href: `${PUBLIC}/docs`, type: "text/html" }];
    const describedby = [{ href: `${PUBLIC}/llms.txt`, type: "text/markdown" }];
    expect(linkset).toEqual([
      { anchor: `${PUBLIC}/api/search`, "service-doc": docs, describedby },
      { anchor: `${PUBLIC}/.well-known/search`, "service-doc": docs, describedby },
      { anchor: `${PUBLIC}/llms.txt`, "service-doc": docs },
      {
        anchor: `${PUBLIC}/r/registry.json`,
        "service-doc": [{ href: `${PUBLIC}/docs/quick-start/shadcn`, type: "text/html" }],
      },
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
      expect(typeOf(await follow(url))?.split(";")[0], url).toBe(type);
    }
  });
});

const repo = resolve(import.meta.dirname, "../..");
/** A file that any origin may read, as the shadcn CLI and its directory do. */
const getJson = async (path: string): Promise<unknown> => {
  const response = await get(path);
  expect(response.status).toBe(200);
  expect(typeOf(response)).toBe("application/json; charset=utf-8");
  expect(response.headers.get("access-control-allow-origin")).toBe("*");
  return response.json();
};

// The rules of https://ui.shadcn.com/docs/registry/registry-index
describe.concurrent("the shadcn registry", () => {
  test("its index lists the blocks, without their source", async () => {
    const index = registrySchema.parse(await getJson("/r/registry.json"));
    expect(index.name).toBe("cropskit");
    expect(index.items.map(({ name }) => name)).toEqual(["cropskit-connect", "cropskit-network"]);
    const files = index.items.flatMap((item) => item.files ?? []);
    expect(files.length).toBeGreaterThan(0);
    expect(files.filter((file) => "content" in file)).toEqual([]);
  });

  test.each(["cropskit-connect", "cropskit-network"])(
    "%s comes with the source of its files",
    async (name) => {
      const item = registryItemSchema.parse(await getJson(`/r/${name}.json`));
      expect(item.name).toBe(name);
      expect(item.files?.length).toBeGreaterThan(0);
      for (const { path, content } of item.files ?? []) {
        expect(content, path).not.toBe("");
        expect(content, path).toBe(readFileSync(resolve(repo, path), "utf8"));
      }
    },
  );

  test("each file is what `shadcn build` makes of registry.json", async ({ onTestFinished }) => {
    const out = await workDir("registry-compare");
    onTestFinished(() => rmSync(out, { recursive: true }));
    const shadcn = resolve(repo, "node_modules/.bin/shadcn");
    await promisify(execFile)(shadcn, ["build", "registry.json", "--output", out], { cwd: repo });
    const built = readdirSync(out);
    expect(built.toSorted()).toEqual([
      "cropskit-connect.json",
      "cropskit-network.json",
      "registry.json",
    ]);
    for (const file of built)
      expect(await getJson(`/r/${file}`), file).toEqual(
        JSON.parse(readFileSync(join(out, file), "utf8")),
      );
  });

  test("a block that does not exist is missing", async () => {
    const response = await get("/r/nope.json");
    expect(response.status).toBe(404);
    // The shadcn CLI parses the body of an error that says it is JSON.
    expect(typeOf(response)).toBeNull();
  });
});

type Tool = {
  name: string;
  description: string;
  inputSchema: { required: string[] };
  outputSchema?: object;
  execute: (input: unknown, options?: { signal: AbortSignal }) => Promise<unknown>;
};
/** Where a browser may offer WebMCP: the draft's place, and the two of Chrome's trials. */
const APIS = ["window.toolManager", "navigator.modelContext", "document.modelContext"] as const;
type Api = (typeof APIS)[number];
declare global {
  interface Window {
    /** What the page registered, by where it did. */
    agentTools?: Partial<Record<Api, Tool[]>>;
    /** How often the page tried to register a tool, and took one back. */
    agentCalls?: { registered: number; aborted: number };
  }
}

/** Stands in for the browser's side of WebMCP, and keeps what the page registers. */
function offerWebMcp(apis: readonly Api[]): void {
  const all: Partial<Record<Api, Tool[]>> = {};
  const calls = { registered: 0, aborted: 0 };
  Object.assign(window, { agentTools: all, agentCalls: calls });
  const hosts = {
    "window.toolManager": window,
    "navigator.modelContext": navigator,
    "document.modelContext": document,
  };
  for (const api of apis) {
    const tools: Tool[] = [];
    all[api] = tools;
    const registerTool = async (
      { naturalLanguageProperties, ...tool }: Tool & { naturalLanguageProperties?: Partial<Tool> },
      { signal }: { signal?: AbortSignal } = {},
    ): Promise<void> => {
      calls.registered += 1;
      // The draft requires these two, and Chrome's trials read the flat ones.
      if (api === "window.toolManager" && !naturalLanguageProperties?.outputSchema)
        throw new TypeError("outputSchema is required");
      if (api !== "window.toolManager" && !tool.description)
        throw new TypeError("description is required");
      if (tools.some(({ name }) => name === tool.name)) throw new Error("registered twice");
      const added = { ...tool, ...naturalLanguageProperties };
      tools.push(added);
      signal?.addEventListener("abort", () => {
        calls.aborted += 1;
        tools.splice(tools.indexOf(added), 1);
      });
    };
    const name = api.slice(api.indexOf(".") + 1);
    Object.defineProperty(hosts[api], name, { value: { registerTool } });
  }
}

type OnFinished = Parameters<typeof visit>[1]["onFinished"];

/** The homepage in a browser that offers WebMCP in these places, once the page used it. */
async function visitWithWebMcp(
  apis: readonly Api[],
  onFinished: OnFinished,
): Promise<Awaited<ReturnType<typeof visit>> & { warnings: string[] }> {
  const warnings: string[] = [];
  const visited = await visit("/", {
    onFinished,
    prepare: async (context) => {
      context.on("console", (message) => {
        if (message.text().includes("WebMCP")) warnings.push(message.text());
      });
      await context.addInitScript(offerWebMcp, apis);
    },
  });
  await visited.page.waitForFunction(() => window.agentCalls?.registered === 2);
  return { ...visited, warnings };
}

/** What a tool returns, or the text of its error. */
const run = (page: Page, name: string, input: unknown): Promise<unknown> =>
  page.evaluate(
    async ([tool, argument]) => {
      const found = Object.values(window.agentTools ?? {})
        .flat()
        .find((one) => one.name === tool);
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
  test.for(APIS)("a page offers its tools on load through %s", async (api, { onTestFinished }) => {
    const { page, asked, warnings } = await visitWithWebMcp([api], onTestFinished);
    const tools = await page.evaluate((from) => {
      const offered = window.agentTools?.[from] ?? [];
      return offered.map(({ name, inputSchema: { required } }) => ({ name, required }));
    }, api);
    expect(tools).toEqual([
      { name: "search_cropskit_docs", required: ["query"] },
      { name: "read_cropskit_doc", required: ["path"] },
    ]);
    expect(await run(page, "search_cropskit_docs", { query: "siwe" })).toEqual({
      results: expect.arrayContaining([
        { title: "Capabilities & SIWE", path: "/docs/learn/capabilities-and-siwe" },
      ]),
    });
    expect(await run(page, "read_cropskit_doc", { path: "/docs" })).toEqual({
      markdown: expect.stringMatching(/^# Introduction/),
    });
    expect(asked).toEqual([]);
    expect(warnings).toEqual([]);
  });

  test("the draft's place comes before the trials'", async ({ onTestFinished }) => {
    const { page } = await visitWithWebMcp(APIS, onTestFinished);
    const counts = await page.evaluate(() =>
      Object.entries(window.agentTools ?? {}).map(([api, tools]) => [api, tools.length]),
    );
    expect(Object.fromEntries(counts)).toEqual({
      "window.toolManager": 2,
      "navigator.modelContext": 0,
      "document.modelContext": 0,
    });
  });

  test("a page can be read by any address that it has", async ({ onTestFinished }) => {
    const { page } = await visitWithWebMcp(["window.toolManager"], onTestFinished);
    for (const [path, title] of [
      ["/docs/learn/capabilities-and-siwe", "# Capabilities & SIWE"],
      ["/docs/learn/capabilities-and-siwe/", "# Capabilities & SIWE"],
      ["/docs/learn/capabilities-and-siwe.md/", "# Capabilities & SIWE"],
      ["/docs/learn/capabilities-and-siwe.md#siwe-server", "# Capabilities & SIWE"],
      ["/docs/", "# Introduction"],
      ["/docs.md", "# Introduction"],
      ["/llms.txt", "# Docs"],
    ] as const)
      expect(await run(page, "read_cropskit_doc", { path }), path).toEqual({
        markdown: expect.stringMatching(new RegExp(`^${title}`)),
      });
  });

  test("a tool says how to fix what it was given", async ({ onTestFinished }) => {
    const { page, asked } = await visitWithWebMcp(["window.toolManager"], onTestFinished);
    const elsewhere = ["/lab", "//example.org/docs", "https://example.org/docs", "/docs/../lab", 7];
    for (const input of [...elsewhere.map((path) => ({ path })), {}, null, undefined])
      expect(await run(page, "read_cropskit_doc", input)).toMatch(/must start with \/docs/);
    for (const input of [{ query: " " }, { query: 7 }, {}, null, undefined])
      expect(await run(page, "search_cropskit_docs", input)).toMatch(
        /must be one or more keywords/,
      );
    expect(await run(page, "read_cropskit_doc", { path: "/docs/nope" })).toMatch(/no page/i);
    expect(asked).toEqual([]);
  });

  test("a tool stops when its caller does, and says when the site is out of reach", async ({
    onTestFinished,
  }) => {
    const { page } = await visitWithWebMcp(["window.toolManager"], onTestFinished);
    // Never answered.
    await page.route("**/api/search?*", () => undefined);
    const stopped = await page.evaluate(async () => {
      const controller = new AbortController();
      const tool = window.agentTools?.["window.toolManager"]?.[0];
      const result = tool?.execute({ query: "siwe" }, { signal: controller.signal });
      controller.abort(new Error("The user moved on"));
      return result?.then(String, String);
    });
    expect(stopped).toBe("Error: The user moved on");

    await page.route("**/docs.md", (route) => route.abort());
    const failed = await page.evaluate(async () => {
      const read = window.agentTools?.["window.toolManager"]?.[1];
      try {
        return String(await read?.execute({ path: "/docs" }));
      } catch (error) {
        return error instanceof Error ? [error.message, String(error.cause)] : [];
      }
    });
    expect(failed).toEqual([
      expect.stringMatching(/connection.*try again/i),
      expect.stringContaining("Failed to fetch"),
    ]);
  });

  test("a move to another page leaves the tools alone", async ({ onTestFinished }) => {
    const { page, warnings } = await visitWithWebMcp(["window.toolManager"], onTestFinished);
    const footer = page.getByRole("navigation", { name: "Footer" });
    await footer.getByRole("link", { name: "Lab" }).click();
    await page.getByRole("heading", { level: 1, name: "Wallet Lab" }).waitFor();
    expect(await page.evaluate(() => window.agentCalls)).toEqual({ registered: 2, aborted: 0 });
    expect(warnings).toEqual([]);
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

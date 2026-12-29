/** The tools that the site offers to an agent in the browser, by https://webmachinelearning.github.io/webmcp/ */

/** Long enough for a slow connection. After that the agent hears that it failed. */
const PATIENCE_MS = 10_000;

type Schema = { type: string; [keyword: string]: unknown };
type Tool = {
  name: string;
  title: string;
  description: string;
  inputSchema: Schema;
  outputSchema: Schema;
  execute: (input: Readonly<Record<string, unknown>>) => Promise<unknown>;
};
type Register = (tool: object, options: { signal: AbortSignal }) => Promise<void> | void;
type Registry = { registerTool: Register };

declare global {
  interface Window {
    toolManager?: Registry;
  }
  interface Navigator {
    modelContext?: Registry;
  }
  interface Document {
    modelContext?: Registry;
  }
}

const text = (description: string): Schema => ({ type: "string", description });
const object = (properties: Record<string, Schema>): Schema => ({
  type: "object",
  properties,
  required: Object.keys(properties),
});

async function load(path: string): Promise<Response> {
  const response = await fetch(path, { signal: AbortSignal.timeout(PATIENCE_MS) });
  if (response.status === 404)
    throw new Error(`There is no page at ${path}. Find one with search_cropskit_docs.`);
  if (!response.ok) throw new Error(`The site answered ${response.status}. Try again later.`);
  return response;
}

/** The Markdown of a page of the docs, wherever on it the agent points. */
function markdownPath(path: unknown): string {
  const { origin } = window.location;
  const url = typeof path === "string" && URL.canParse(path, origin) ? new URL(path, origin) : null;
  if (url?.origin === origin) {
    if (url.pathname === "/llms.txt") return url.pathname;
    if (/^\/docs(?:[/.]|$)/.test(url.pathname))
      return `${url.pathname.replace(/\/$|\.md$/, "")}.md`;
  }
  throw new Error("`path` must start with /docs, as in /docs/learn/architecture, or be /llms.txt.");
}

const tools: readonly Tool[] = [
  {
    name: "search_cropskit_docs",
    title: "Search the cropskit docs",
    description:
      "Finds pages and sections of the cropskit docs by keyword. Read a result with read_cropskit_doc.",
    inputSchema: object({ query: text("Keywords, such as an export, an EIP or a task.") }),
    outputSchema: object({
      results: {
        type: "array",
        items: object({
          title: text("The page, the section or the passage that matches."),
          path: text("Where it is on this site."),
        }),
      },
    }),
    execute: async ({ query }) => {
      if (typeof query !== "string" || query.trim() === "")
        throw new Error("`query` must be one or more keywords.");
      const response = await load(`/api/search?${new URLSearchParams({ query })}`);
      const found: { content: string; url: string }[] = await response.json();
      return { results: found.map(({ content, url }) => ({ title: content, path: url })) };
    },
  },
  {
    name: "read_cropskit_doc",
    title: "Read a page of the cropskit docs",
    description:
      "Returns a page of the cropskit docs as Markdown. /llms.txt is the index of all pages.",
    inputSchema: object({ path: text("A path that starts with /docs, or /llms.txt.") }),
    outputSchema: object({ markdown: text("The whole page.") }),
    execute: async ({ path }) => ({ markdown: await (await load(markdownPath(path))).text() }),
  },
];

/** Registers a tool in the shape that this browser takes, if it takes any. */
async function register(
  { name, execute, outputSchema, ...about }: Tool,
  signal: AbortSignal,
): Promise<void> {
  if (window.toolManager) {
    const annotations = { effectHint: "none", outputTrustHint: "trusted" };
    const naturalLanguageProperties = { ...about, outputSchema, annotations };
    return window.toolManager.registerTool(
      { name, naturalLanguageProperties, execute },
      { signal },
    );
  }
  // Chrome's trial takes one flat object. Delete this once its releases have `window.toolManager`.
  const trial = navigator.modelContext ?? document.modelContext;
  const annotations = { readOnlyHint: true };
  return trial?.registerTool({ name, ...about, annotations, execute }, { signal });
}

/** Offers the tools until the signal aborts. The page works the same if the browser refuses one. */
export function offerTools(signal: AbortSignal): void {
  for (const tool of tools)
    register(tool, signal).catch((error: unknown) => {
      if (!signal.aborted) console.warn(`WebMCP refused ${tool.name}`, error);
    });
}

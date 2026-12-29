/**
 * What `vite.config.ts` tells Nitro about agents. Nitro sends these headers from its own server, and
 * writes them down for Vercel, whose CDN serves the built pages without asking that server.
 */
import registry from "../../../../registry.json" with { type: "json" };

const markdown = "text/markdown; charset=utf-8";

const links = [
  '</llms.txt>; rel="describedby"; type="text/markdown"',
  '</.well-known/api-catalog>; rel="api-catalog"',
  '</.well-known/ai-catalog.json>; rel="ai-catalog"',
  '</.well-known/agent-skills/index.json>; rel="https://agentskills.io/rel/index"',
  '</docs>; rel="service-doc"',
];

/** A page can be HTML or Markdown. The rule replaces what the server says, so it names both headers. */
const page = { headers: { Link: links.join(", "), Vary: "Accept, Accept-Encoding" } };

/** What the shadcn CLI reads: the index, and each block with the source of its files. */
export const registryPaths = ["registry", ...registry.items.map(({ name }) => name)].map(
  (name) => `/r/${name}.json`,
);

export const agentHeaders = {
  "/": page,
  "/docs/**": page,
  // A file's type comes from its extension, which is wrong for these or absent.
  "/llms.txt": { headers: { "Content-Type": markdown } },
  "/llms-full.txt": { headers: { "Content-Type": markdown } },
  "/sitemap.xml": { headers: { "Content-Type": "application/xml; charset=utf-8" } },
  // Only what is there: the CLI parses the body of an error that says it is JSON.
  ...Object.fromEntries(
    registryPaths.map((path) => [
      path,
      {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Access-Control-Allow-Origin": "*",
        },
      },
    ]),
  ),
  "/.well-known/**": { headers: { "Access-Control-Allow-Origin": "*" } },
  "/.well-known/agent-skills/index.json": {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  },
  "/.well-known/ai-catalog.json": {
    headers: { "Content-Type": "application/ai-catalog+json; charset=utf-8" },
  },
  "/.well-known/api-catalog": {
    headers: {
      "Content-Type":
        'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"; charset=utf-8',
      // RFC 9727, section 2: a HEAD request gets this link.
      Link: '</.well-known/api-catalog>; rel="api-catalog"',
    },
  },
};

/**
 * Sends a page request that mentions Markdown to our server, which weighs the whole header. It has to
 * come before Vercel looks for a file, and a rewrite in `vercel.json` comes after.
 */
export const markdownRoute = {
  src: "^/(?:docs(?:/(?!.*\\.(?:md|txt)/?$).*)?)?$",
  has: [{ type: "header" as const, key: "accept", value: "(?i:.*text/(?:markdown|x-markdown).*)" }],
  dest: "/__server",
};

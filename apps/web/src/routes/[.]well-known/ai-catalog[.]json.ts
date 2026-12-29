import { createFileRoute } from "@tanstack/react-router";
import { appName, siteUrl } from "@/lib/shared";

const { host } = new URL(siteUrl);

/** The manifest of Agentic Resource Discovery, in the AI Catalog format. */
const catalog = {
  // What the format asks of implementations until 1.0 is final.
  specVersion: "0.9",
  host: { displayName: appName, identifier: host, documentationUrl: `${siteUrl}/docs` },
  entries: [
    {
      identifier: `urn:air:${host}:docs`,
      displayName: "cropskit documentation",
      type: "text/markdown",
      url: `${siteUrl}/llms.txt`,
      representativeQueries: [
        "How do I add a connect wallet button to a Next.js app?",
        "Which wallet kit works with wagmi v3 and viem v2?",
        "How do I test wallet connection failures without a browser extension?",
      ],
    },
    {
      identifier: `urn:air:${host}:docs/search`,
      displayName: "cropskit documentation search",
      type: "text/markdown",
      url: `${siteUrl}/.well-known/search`,
      representativeQueries: [
        "Search the cropskit docs for Sign-In with Ethereum",
        "Find the cropskit hook that switches networks",
        "Look up a cropskit error code",
      ],
    },
    {
      identifier: `urn:air:${host}:agent-skills`,
      displayName: "cropskit Agent Skills",
      type: "application/json",
      url: `${siteUrl}/.well-known/agent-skills/index.json`,
      representativeQueries: [
        "Migrate my app from RainbowKit to cropskit",
        "Upgrade a RainbowKit app from wagmi v2 to wagmi v3",
      ],
    },
    {
      identifier: `urn:air:${host}:api-catalog`,
      displayName: "cropskit API catalog",
      type: "application/linkset+json",
      url: `${siteUrl}/.well-known/api-catalog`,
      representativeQueries: [
        "Which HTTP endpoints do the cropskit docs offer?",
        "Is there an API to search the cropskit docs?",
      ],
    },
  ],
};

export const Route = createFileRoute("/.well-known/ai-catalog.json")({
  server: { handlers: { GET: () => Response.json(catalog) } },
});

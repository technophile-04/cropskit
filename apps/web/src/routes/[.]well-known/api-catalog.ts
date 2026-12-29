import { createFileRoute } from "@tanstack/react-router";
import { siteUrl } from "@/lib/shared";

const docs = { "service-doc": [{ href: `${siteUrl}/docs`, type: "text/html" }] };
const described = {
  ...docs,
  describedby: [{ href: `${siteUrl}/llms.txt`, type: "text/markdown" }],
};

/** The linkset of RFC 9727. */
const catalog = {
  linkset: [
    { anchor: `${siteUrl}/api/search`, ...described },
    { anchor: `${siteUrl}/.well-known/search`, ...described },
    { anchor: `${siteUrl}/llms.txt`, ...docs },
    {
      anchor: `${siteUrl}/r/registry.json`,
      "service-doc": [{ href: `${siteUrl}/docs/quick-start/shadcn`, type: "text/html" }],
    },
  ],
};

export const Route = createFileRoute("/.well-known/api-catalog")({
  server: { handlers: { GET: () => Response.json(catalog) } },
});

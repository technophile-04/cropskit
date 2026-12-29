import { createFileRoute } from "@tanstack/react-router";
import { docsSearch } from "@/lib/search";
import { agentSearchUrl, siteUrl } from "@/lib/shared";
import { source } from "@/lib/source";

type Page = ReturnType<typeof source.getPages>[number];

const asLink = ({ url, data }: Page): string =>
  `- [${data.title}](${siteUrl}${url}): ${data.description}`;

const everyPage = `Every page is listed in ${siteUrl}/llms.txt.`;

function usage(): string {
  const start = source
    .getPages()
    .filter(({ slugs: [section] }) => (section ?? "quick-start") === "quick-start");
  return `Search the cropskit docs with \`GET ${agentSearchUrl}\`. ${everyPage}\n\nStart here:\n\n${start.map(asLink).join("\n")}`;
}

async function answer(query: string): Promise<string> {
  if (query === "") return usage();
  const results = await docsSearch.search(query);
  const pages = new Map(source.getPages().map((page) => [page.url, page]));
  const found = results.flatMap(({ type, url }) => (type === "page" ? (pages.get(url) ?? []) : []));
  if (found.length === 0) return `No page matches. Try fewer or other words. ${everyPage}`;
  return `${found.map(asLink).join("\n")}\n\nAdd \`.md\` to an address to read it as Markdown.`;
}

export const Route = createFileRoute("/.well-known/search")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const query = new URL(request.url).searchParams.get("q")?.trim() ?? "";
        return new Response(`# Search results\n\n${await answer(query)}\n`, {
          headers: { "Content-Type": "text/markdown; charset=utf-8", "Accept-Query": "q" },
        });
      },
    },
  },
});

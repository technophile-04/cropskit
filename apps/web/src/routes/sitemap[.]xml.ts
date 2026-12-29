import { createFileRoute } from "@tanstack/react-router";
import { siteUrl } from "@/lib/shared";
import { source } from "@/lib/source";

function sitemap(): string {
  const paths = ["/", "/lab", ...source.getPages().map(({ url }) => url)];
  const urls = paths.map((path) => `  <url><loc>${siteUrl}${path}</loc></url>\n`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}</urlset>\n`;
}

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: () =>
        new Response(sitemap(), { headers: { "Content-Type": "application/xml; charset=utf-8" } }),
    },
  },
});

import { createFileRoute } from "@tanstack/react-router";
import { sitemapOf } from "@/lib/sitemap";
import { source } from "@/lib/source";

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: () => {
        const paths = ["/", "/lab", ...source.getPages().map(({ url }) => url)];
        return new Response(sitemapOf(paths), {
          headers: { "Content-Type": "application/xml; charset=utf-8" },
        });
      },
    },
  },
});

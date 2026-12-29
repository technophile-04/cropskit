import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import fontUrl from "@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2?url";
import { RootProvider } from "fumadocs-ui/provider/tanstack";
import { WebMcp } from "@/components/web-mcp";
import { agentSearchUrl, appName, siteUrl } from "@/lib/shared";
import appCss from "@/styles/app.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: appName },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: appName },
      { name: "twitter:card", content: "summary" },
      {
        name: "google-site-verification",
        content: "bo0l5ucXpnUHMdSOKhgzbMIyuoAiRB-yUj2e_16wgus",
      },
      { name: "agent:endpoint", content: agentSearchUrl },
      { name: "agent:method", content: "GET" },
      {
        name: "agent:instructions",
        content:
          "Search the cropskit docs with keywords instead of crawling them. Results are Markdown.",
      },
      { name: "agent:documentation", content: `${siteUrl}/llms.txt` },
    ],
    links: [
      { rel: "preload", href: fontUrl, as: "font", type: "font/woff2", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
    ],
  }),
  component: Root,
});

function Root() {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className="flex min-h-screen flex-col">
        <RootProvider>
          <Outlet />
        </RootProvider>
        <WebMcp />
        <Scripts />
      </body>
    </html>
  );
}

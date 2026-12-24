import { globSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { fumadocsMdx } from "fumadocs-mdx/vite";
import { defineConfig } from "vite";

const pages = globSync("content/docs/**/*.mdx", { cwd: import.meta.dirname }).map((path) =>
  path.replace("content", "").replace(/(\/index)?\.mdx$/, ""),
);

export default defineConfig({
  server: { port: 3000 },
  plugins: [
    fumadocsMdx(),
    tailwindcss(),
    tanstackStart({
      prerender: { enabled: true, crawlLinks: true, failOnError: true },
      // The crawler finds pages by their links. Nothing on a page links to these.
      pages: ["/llms.txt", "/llms-full.txt", ...pages.map((url) => `${url}.md`)].map((path) => ({
        path,
      })),
    }),
    react(),
  ],
  resolve: { tsconfigPaths: true },
});

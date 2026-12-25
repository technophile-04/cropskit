import { globSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { fumadocsMdx } from "fumadocs-mdx/vite";
import { nitro } from "nitro/vite";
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
      prerender: {
        enabled: true,
        crawlLinks: true,
        failOnError: true,
        // To the crawler, each anchor or query of a page is a page too. They all wrote the same file at
        // once, which cut off random pages, and a page without its last scripts never hydrates.
        // Delete this once TanStack Start's `prerender` drops both before it looks for repeats.
        filter: ({ path }) => !/[?#]/.test(path),
      },
      // The crawler finds pages by their links. Nothing on a page links to these.
      pages: ["/llms.txt", "/llms-full.txt", ...pages.map((url) => `${url}.md`)].map((path) => ({
        path,
      })),
    }),
    nitro(),
    react(),
  ],
  resolve: {
    tsconfigPaths: true,
    // The workspace packages bring their own links to these, and hooks need a single copy.
    dedupe: ["react", "react-dom", "wagmi", "@wagmi/core", "viem", "@tanstack/react-query"],
  },
  // Fumadocs loads Base UI file by file. Bundling it for our own packages would add a second copy,
  // whose React contexts do not reach the first, and the dev server's markup would not match.
  optimizeDeps: { exclude: ["@base-ui/react"] },
});

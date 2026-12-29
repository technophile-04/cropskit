import { globSync } from "node:fs";
import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { fumadocsMdx } from "fumadocs-mdx/vite";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import { previewCdn } from "./preview-cdn.ts";
import { agentHeaders, markdownRoute, registryPaths } from "./src/lib/agent-routes.ts";

const pages = globSync("content/docs/**/*.mdx", { cwd: import.meta.dirname }).map((path) =>
  path.replace("content", "").replace(/(\/index)?\.mdx$/, ""),
);

const skills = globSync("*/SKILL.md", {
  cwd: resolve(import.meta.dirname, "../../packages/cli/skills"),
});

/** What no page links to, so the crawler cannot find it. */
const unlinked = [
  "/llms.txt",
  "/llms-full.txt",
  ...pages.map((url) => `${url}.md`),
  "/sitemap.xml",
  "/.well-known/api-catalog",
  "/.well-known/ai-catalog.json",
  "/.well-known/agent-skills/index.json",
  ...registryPaths,
  ...skills.map((path) => `/.well-known/agent-skills/${path}`),
];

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
      pages: unlinked.map((path) => ({ path })),
    }),
    previewCdn(),
    nitro({
      routeRules: agentHeaders,
      vercel: { config: { version: 3, routes: [markdownRoute] } },
    }),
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

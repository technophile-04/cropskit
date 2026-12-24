import { resolve } from "node:path";
import { defineConfig } from "vite-plus";

const page = (name: string): string => resolve(import.meta.dirname, name);

export default defineConfig({
  // The workspace packages bring their own links to these, and hooks need a single copy.
  resolve: { dedupe: ["react", "react-dom", "wagmi", "viem", "@tanstack/react-query"] },
  optimizeDeps: {
    // Found while the page runs otherwise, which makes Vite reload it in the middle of a click.
    include: [
      "@walletconnect/universal-provider",
      "viem/ens",
      "@cropskit/ui > @base-ui/react/dialog",
      "@cropskit/ui > @base-ui/react/popover",
    ],
  },
  build: { rolldownOptions: { input: [page("index.html"), page("preview.html")] } },
});

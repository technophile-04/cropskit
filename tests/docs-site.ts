/** Runs the real docs site for a test, and lets the test rewrite a page of it. */
import { relative, resolve } from "node:path";
import { createServer } from "vite-plus";

const root = resolve(import.meta.dirname, "../apps/web");

export type DocsSite = { url: string; close: () => Promise<void> };

/** `pages` replaces the text of pages, by their path below `content/docs`. */
export async function startDocsSite(
  cacheDir: string,
  pages: Readonly<Record<string, string>> = {},
): Promise<DocsSite> {
  const server = await createServer({
    root,
    cacheDir: `node_modules/${cacheDir}`,
    server: { host: "127.0.0.1", port: 0 },
    logLevel: "error",
    plugins: [
      {
        name: "test:rewrite-pages",
        enforce: "pre",
        load: (id) => pages[relative(resolve(root, "content/docs"), id.replace(/\?.*$/, ""))],
      },
    ],
  });
  await server.listen();
  const url = server.resolvedUrls?.local[0];
  if (url === undefined) throw new Error("The docs site has no address");
  return { url, close: () => server.close() };
}

import type { Plugin } from "vite";
import { agentHeaders } from "./src/lib/agent-routes.ts";
import { preferredTwin } from "./src/lib/markdown-twin.ts";

const headersFor = (path: string): Map<string, string> =>
  new Map(
    Object.entries(agentHeaders)
      .filter(([pattern]) =>
        pattern.endsWith("/**") ? `${path}/`.startsWith(pattern.slice(0, -2)) : path === pattern,
      )
      .flatMap(([, { headers }]) =>
        Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value] as const),
      ),
  );

/** Drops these names from the flat list of names and values that Nitro sends. */
const without = (sent: readonly unknown[], names: ReadonlyMap<string, string>): unknown[] =>
  sent.filter((_, index) => !names.has(String(sent[index - (index % 2)]).toLowerCase()));

/**
 * Makes `vite preview` treat a built file as Vercel's CDN does. Nitro's own preview sends the file
 * before it looks at `routeRules` or a middleware. Delete this once it applies both.
 */
export const previewCdn = (): Plugin => ({
  name: "cropskit:preview-cdn",
  configurePreviewServer({ middlewares }) {
    middlewares.use((req, res, next) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      const headers = headersFor(url.pathname.replace(/(?<=.)\/$/, ""));
      const twin = preferredTwin(
        new Request(url, { headers: { accept: req.headers.accept ?? "" } }),
      );
      if (twin !== undefined) {
        req.url = twin;
        headers.set("content-type", "text/markdown; charset=utf-8");
      }
      res.setHeaders(headers);
      const writeHead = res.writeHead.bind(res);
      res.writeHead = (...args: unknown[]) =>
        Reflect.apply(
          writeHead,
          undefined,
          args.map((arg) => (Array.isArray(arg) ? without(arg, headers) : arg)),
        );
      next();
    });
  },
});

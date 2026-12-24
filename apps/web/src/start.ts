import { redirect } from "@tanstack/react-router";
import { createCsrfMiddleware, createMiddleware, createStart } from "@tanstack/react-start";
import { isMarkdownPreferred } from "fumadocs-core/negotiation";
import { findRedirect } from "@/lib/redirects";
import { docsRoute } from "@/lib/shared";

const csrf = createCsrfMiddleware({ filter: (ctx) => ctx.handlerType === "serverFn" });

/** Sends an agent that asks for Markdown to the `.md` twin of the page. */
const markdown = createMiddleware().server(({ next, request }) => {
  const url = new URL(request.url);
  const isPage = url.pathname.startsWith(docsRoute) && !/\.(md|txt)$/.test(url.pathname);
  if (isPage && isMarkdownPreferred(request)) {
    url.pathname += ".md";
    throw redirect({ href: url.href, headers: { Vary: "Accept" } });
  }
  return next();
});

/** Sends an old address to the page, or to the `.md` twin, that took its place. */
const moved = createMiddleware().server(({ next, request }) => {
  const url = new URL(request.url);
  const [, path = "", extension = ""] = /^(.*?)\/?(\.md)?$/.exec(url.pathname) ?? [];
  const target = findRedirect(path);
  if (target === undefined) return next();
  url.pathname = target + extension;
  throw redirect({ href: url.href, statusCode: 301 });
});

export const startInstance = createStart(() => ({ requestMiddleware: [csrf, moved, markdown] }));

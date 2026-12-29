import { redirect } from "@tanstack/react-router";
import { createCsrfMiddleware, createMiddleware, createStart } from "@tanstack/react-start";
import { preferredTwin } from "@/lib/markdown-twin";
import { findRedirect } from "@/lib/redirects";
import { markdownAt } from "@/lib/source";

const csrf = createCsrfMiddleware({ filter: (ctx) => ctx.handlerType === "serverFn" });

/** Answers a client that asks for Markdown with the `.md` twin of the page. */
const markdown = createMiddleware().server(({ next, request }) => {
  const twin = preferredTwin(request);
  return twin === undefined ? next() : markdownAt(twin);
});

/** Sends an old address to the page, or to the `.md` twin, that took its place. */
const moved = createMiddleware().server(({ next, request }) => {
  const url = new URL(request.url);
  const [, path = "", extension = ""] = /^(.*?)\/?(\.md)?$/.exec(url.pathname) ?? [];
  const target = findRedirect(path);
  if (target === undefined) return next();
  url.pathname = target + (preferredTwin(request) === undefined ? extension : ".md");
  throw redirect({ href: url.href, statusCode: 301 });
});

export const startInstance = createStart(() => ({ requestMiddleware: [csrf, moved, markdown] }));

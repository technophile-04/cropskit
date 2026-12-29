import { isMarkdownPreferred } from "fumadocs-core/negotiation";

/** Where the Markdown of a page is, if it has any and the client would rather read that. */
export function preferredTwin(request: Request): string | undefined {
  const path = new URL(request.url).pathname.replace(/\/$/, "");
  const isPage = /^(?:\/docs(?:\/.*)?)?$/.test(path) && !/\.(?:md|txt)$/.test(path);
  if (!isPage || !isMarkdownPreferred(request)) return undefined;
  return path === "" ? "/llms.txt" : `${path}.md`;
}

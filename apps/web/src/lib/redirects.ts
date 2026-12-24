import moved from "../../docs-redirects.json";

const redirects: Record<string, string> = moved;

/** Where a page of the docs, or an anchor on one, moved to. `pnpm check:docs` keeps the list true. */
export const findRedirect = (url: string): string | undefined =>
  Object.hasOwn(redirects, url) ? redirects[url] : undefined;

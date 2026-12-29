/** How much a client wants each media range of its `Accept` header. RFC 9110, section 12.4.2. */
const weigh = (accept: string): ReadonlyMap<string, number> =>
  new Map(
    accept
      .toLowerCase()
      .split(",")
      .map((range) => {
        const [type = "", ...parameters] = range.split(";").map((part) => part.trim());
        const weight = parameters.find((parameter) => parameter.startsWith("q="));
        return [type, weight === undefined ? 1 : Number(weight.slice(2)) || 0];
      }),
  );

/**
 * Whether a client would rather read Markdown, which it has to name. The most specific range decides
 * about HTML. Fumadocs has a helper for this, but there `text/html;q=0` loses to the wildcard.
 */
function prefersMarkdown(accept: string): boolean {
  const weights = weigh(accept);
  const markdown = Math.max(weights.get("text/markdown") ?? 0, weights.get("text/x-markdown") ?? 0);
  const html = weights.get("text/html") ?? weights.get("text/*") ?? weights.get("*/*") ?? 0;
  return markdown > 0 && markdown >= html;
}

/** Where the Markdown of a page is, if it has any and the client would rather read that. */
export function preferredTwin(request: Request): string | undefined {
  const path = new URL(request.url).pathname.replace(/\/$/, "");
  const isPage = /^(?:\/docs(?:\/.*)?)?$/.test(path) && !/\.(?:md|txt)$/.test(path);
  if (!isPage || !prefersMarkdown(request.headers.get("accept") ?? "")) return undefined;
  return path === "" ? "/llms.txt" : `${path}.md`;
}

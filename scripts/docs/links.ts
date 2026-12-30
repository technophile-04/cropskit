/** The checks on how pages refer to each other, and on the URLs that they have had. */
import { isScenarioId } from "../../apps/web/src/components/lab/scenarios.ts";
import type { Page } from "./site.ts";

export type Urls = Record<string, readonly string[]>;
export type Redirects = Record<string, string>;

/** Pages of the site that are not docs. */
const OTHER_PAGES = new Set(["/", "/lab", "/llms.txt", "/llms-full.txt"]);

const LAB = "/lab?scenario=";

/** The lab opens its first scenario for one that it does not know, so nobody would notice a typo. */
const isOtherPage = (href: string): boolean =>
  OTHER_PAGES.has(href) || (href.startsWith(LAB) && isScenarioId(href.slice(LAB.length)));

const ERRORS_PAGE = "/docs/reference/core/errors";

const hasUrl = (urls: Urls, url: string): boolean => {
  const [path = "", anchor] = url.split("#");
  const anchors = Object.hasOwn(urls, path) ? urls[path] : undefined;
  return anchors !== undefined && (anchor === undefined || anchors.includes(anchor));
};

/** Every entry that a name can link to. Two packages may export the same name. */
export function entryUrls(pages: readonly Page[]): Map<string, string[]> {
  const entries = new Map<string, string[]>();
  for (const page of pages) {
    if (page.specifier === undefined && page.url !== ERRORS_PAGE) continue;
    for (const { name } of page.entries)
      entries.set(name, [...(entries.get(name) ?? []), `${page.url}#${name}`]);
  }
  return entries;
}

/** The name in `<ConnectButton />`, `useWallet()`, `Siwe["signIn"]` or `CropsKitError.code`. */
function mentionedName(text: string): string | undefined {
  const [, name] =
    /^<?([A-Za-z_]\w*)(?=$|[\s(<>[{/])/.exec(text) ?? /^([A-Z]\w*)\./.exec(text) ?? [];
  return name;
}

const linksMentions = ({ section }: Page): boolean => section !== "reference" && section !== "";

type MissingLink = { page: Page; mention: Page["mentions"][number]; targets: string[] };

export function missingLinks(pages: readonly Page[]): MissingLink[] {
  const entries = entryUrls(pages);
  return pages.filter(linksMentions).flatMap((page) =>
    page.mentions.flatMap((mention) => {
      const targets = entries.get(mentionedName(mention.text) ?? "") ?? [];
      const isLinked = targets.length === 0 || targets.includes(mention.href ?? "");
      return isLinked ? [] : [{ page, mention, targets }];
    }),
  );
}

const linksToLearn = (href: string): boolean => /^\/docs\/learn\/[^#]+#./.test(href);

/** Learn and Guides link to Reference and Guides to Learn, and Reference links back to Learn. */
export function checkCrossLinks(pages: readonly Page[]): string[] {
  const unlinked = missingLinks(pages).map(
    ({ page, mention, targets }) =>
      `${page.file}:${mention.line} \`${mention.text}\` has to link to ${targets.join(" or ")}`,
  );
  const detached = pages.flatMap((page) => {
    if (page.section === "guides" || page.section === "quick-start")
      return page.links.some(({ href }) => linksToLearn(href))
        ? []
        : [`${page.file}:1 this page links to no concept in Learn`];
    return page.section === "reference"
      ? page.entries
          .filter(({ name }) =>
            page.links.every(({ href, entry }) => entry !== name || !linksToLearn(href)),
          )
          .map(({ name, line }) => `${page.file}:${line} \`${name}\` links to no concept in Learn`)
      : [];
  });
  return [...unlinked, ...detached];
}

/** Every internal link leads to a page that exists, and to a heading on it. */
export function checkLinks(pages: readonly Page[], urls: Urls): string[] {
  const anchors = pages.flatMap(({ file, headings }) =>
    headings.flatMap(({ id, text, line }, index) => {
      if (id === undefined) return [`${file}:${line} "${text}" needs an anchor, as in \`[#name]\``];
      return headings.findIndex((heading) => heading.id === id) < index
        ? [`${file}:${line} two headings have the anchor #${id}`]
        : [];
    }),
  );
  const links = pages.flatMap(({ file, url, links: all }) =>
    all.flatMap(({ href, line }) => {
      if (/^[a-z]+:/.test(href) || isOtherPage(href)) return [];
      const target = href.startsWith("#") ? `${url}${href}` : href;
      return hasUrl(urls, target) ? [] : [`${file}:${line} ${href} does not exist`];
    }),
  );
  return [...anchors, ...links];
}

/**
 * Where a URL leads by now, the way the site does it: the page redirects, the browser keeps the
 * anchor, and the page that it lands on looks the anchor up.
 */
function follow(url: string, urls: Urls, redirects: Redirects): string | undefined {
  const [path = "", anchor] = url.split("#");
  const page = Object.hasOwn(urls, path) ? path : redirects[path];
  if (page === undefined || !hasUrl(urls, page)) return undefined;
  if (anchor === undefined || hasUrl(urls, `${page}#${anchor}`)) return page;
  const alias = redirects[`${page}#${anchor}`];
  return alias !== undefined && hasUrl(urls, alias) ? alias : undefined;
}

/** Every URL that the site ever had still leads somewhere, and every URL it has is on record. */
export function checkUrls(recorded: Urls, urls: Urls, redirects: Redirects): string[] {
  const flat = (all: Urls): string[] =>
    Object.entries(all).flatMap(([url, anchors]) => [url, ...anchors.map((id) => `${url}#${id}`)]);
  const lost = flat(recorded)
    .filter((url) => follow(url, urls, redirects) === undefined)
    .map((url) => {
      const [path = "", anchor] = url.split("#");
      const page = redirects[path] ?? path;
      const key = anchor === undefined || !hasUrl(urls, page) ? path : `${page}#${anchor}`;
      return `${url} is gone. Say where it went: add "${key}" to apps/web/docs-redirects.json`;
    });
  const unrecorded = flat(urls)
    .filter((url) => !hasUrl(recorded, url))
    .map((url) => `${url} is not in apps/web/docs-urls.json. Run \`pnpm docs:urls\``);
  const pointless = Object.entries(redirects).flatMap(([from, to]) => {
    if (hasUrl(urls, from)) return [`${from} redirects, but it still exists`];
    if (!hasUrl(urls, to)) return [`${from} redirects to ${to}, which does not exist`];
    if (!from.includes("#") && to.includes("#"))
      return [`${from} is a page, so it has to redirect to a page, or its anchors are lost`];
    return [];
  });
  return [...new Set([...lost, ...unrecorded, ...pointless])];
}

/** Adds what is new, and keeps what is gone, because old links to it are still out there. */
export function mergeUrls(recorded: Urls, urls: Urls): Urls {
  const paths = [...new Set([...Object.keys(recorded), ...Object.keys(urls)])].toSorted();
  return Object.fromEntries(
    paths.map((path) => [
      path,
      [...new Set([...(recorded[path] ?? []), ...(urls[path] ?? [])])].toSorted(),
    ]),
  );
}

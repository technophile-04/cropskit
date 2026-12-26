/** Reads the docs site's pages into what the checks need: headings, links, code and mentions. */
import { existsSync, globSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Heading as HeadingNode, Link, Nodes, Root } from "mdast";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkMdx from "remark-mdx";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { SKIP, visitParents } from "unist-util-visit-parents";
import { parse } from "yaml";

export type Heading = { text: string; id: string | undefined; depth: number; line: number };

/** A heading whose whole text is one name in code. Its content runs until the next such heading. */
export type Entry = { name: string; id: string | undefined; line: number };

export type CodeBlock = {
  language: string;
  meta: string;
  code: string;
  /** Relative to the root of the repo. The page, unless it includes the code from elsewhere. */
  file: string;
  /** The line of its first line of code. */
  line: number;
  /** The entry it is part of. */
  entry: string | undefined;
  /** The `<ExamplePreview>` around it. It has no name if that is not a plain string. */
  preview: { name: string | undefined; line: number } | undefined;
};

export type PageLink = { href: string; line: number; entry: string | undefined };

/** Inline code outside of headings. */
export type Mention = {
  text: string;
  line: number;
  /** Where in the file it is, from its first backtick to its last. */
  range: [start: number, end: number];
  /** Where it links to. */
  href: string | undefined;
};

export type Page = {
  /** Relative to the root of the repo. */
  file: string;
  url: string;
  source: string;
  /** The first directory below `content/docs`. */
  section: string;
  /** On a Reference page, the entry point whose exports it covers. */
  specifier: string | undefined;
  headings: Heading[];
  entries: Entry[];
  blocks: CodeBlock[];
  links: PageLink[];
  mentions: Mention[];
  /** The React components that it renders. */
  components: { name: string; line: number }[];
  /** The files that it includes, but that do not exist. */
  missing: { path: string; line: number }[];
};

export const CONTENT = "apps/web/content/docs";

const processor = unified().use(remarkParse).use(remarkFrontmatter).use(remarkGfm).use(remarkMdx);

export const parsePage = (source: string): Root => processor.parse(source);

const textOf = (nodes: readonly Nodes[]): string =>
  nodes
    .map((node) => ("value" in node ? node.value : "children" in node ? textOf(node.children) : ""))
    .join("");

/** The value of an attribute that is a plain string, such as `a="b"` or `a={"b"}`. */
function attributeOf(node: Nodes, name: string): string | undefined {
  if (!("attributes" in node)) return undefined;
  for (const attribute of node.attributes)
    if (attribute.type === "mdxJsxAttribute" && attribute.name === name) {
      const { value } = attribute;
      if (typeof value === "string") return value;
      const [statement] = value?.data?.estree?.body ?? [];
      if (statement?.type !== "ExpressionStatement") return undefined;
      const { expression } = statement;
      if (expression.type === "Literal" && typeof expression.value === "string")
        return expression.value;
    }
  return undefined;
}

function previewAround(parents: readonly Nodes[]): CodeBlock["preview"] {
  const preview = parents.findLast(
    (parent) => "name" in parent && parent.name === "ExamplePreview",
  );
  return preview && { name: attributeOf(preview, "demo"), line: preview.position?.start.line ?? 0 };
}

/** Fumadocs reads a trailing `[#id]` as the anchor. */
function readHeading(node: HeadingNode): Heading {
  const [, text = "", id] = /^(.*?)\s*(?:\[#([^\]\s]+)\])?$/s.exec(textOf(node.children)) ?? [];
  return { text, id, depth: node.depth, line: node.position?.start.line ?? 0 };
}

function readPage(root: string, path: string): Page {
  const file = join(CONTENT, path);
  const source = readFileSync(join(root, file), "utf8");
  const slug = path.replace(/\.mdx$/, "").replace(/(^|\/)index$/, "");
  const page: Page = {
    file,
    url: slug === "" ? "/docs" : `/docs/${slug}`,
    source,
    section: slug.split("/")[0] ?? "",
    specifier: undefined,
    headings: [],
    entries: [],
    blocks: [],
    links: [],
    mentions: [],
    components: [],
    missing: [],
  };

  let entry: { name: string; depth: number } | undefined;
  /** `<include lang="tsx">../file.tsx</include>`, which Fumadocs turns into a code block. */
  const include = (node: Nodes, line: number, preview: CodeBlock["preview"]): void => {
    const link = "children" in node ? textOf(node.children).trim() : "";
    const target = join(dirname(file), link);
    if (!existsSync(join(root, target))) {
      page.missing.push({ path: link, line });
      return;
    }
    page.blocks.push({
      language: attributeOf(node, "lang") ?? "",
      meta: attributeOf(node, "meta") ?? "",
      code: readFileSync(join(root, target), "utf8").trimEnd(),
      file: target,
      line: 1,
      entry: entry?.name,
      preview,
    });
  };
  const tree = parsePage(source);
  visitParents(tree, (node, parents) => {
    const line = node.position?.start.line ?? 0;
    switch (node.type) {
      case "yaml": {
        const data: { package?: string } = parse(node.value);
        page.specifier = data.package;
        return undefined;
      }
      case "heading": {
        const heading = readHeading(node);
        page.headings.push(heading);
        const isEntry =
          node.children[0]?.type === "inlineCode" && node.children[0].value === heading.text;
        if (isEntry) page.entries.push({ name: heading.text, id: heading.id, line });
        if (isEntry) entry = { name: heading.text, depth: heading.depth };
        else if (entry && heading.depth <= entry.depth) entry = undefined;
        // The heading is a link to itself, so it cannot hold another one.
        return SKIP;
      }
      case "code":
        page.blocks.push({
          language: node.lang ?? "",
          meta: node.meta ?? "",
          code: node.value,
          file,
          line: line + 1,
          entry: entry?.name,
          preview: previewAround(parents),
        });
        return undefined;
      case "link":
        page.links.push({ href: node.url, line, entry: entry?.name });
        return undefined;
      case "mdxJsxFlowElement":
      case "mdxJsxTextElement": {
        if (node.name === "include") {
          include(node, line, previewAround(parents));
          return SKIP;
        }
        if (node.name !== null && /^[A-Z]/.test(node.name))
          page.components.push({ name: node.name, line });
        const href = attributeOf(node, "href");
        if (href !== undefined) page.links.push({ href, line, entry: entry?.name });
        return undefined;
      }
      case "inlineCode":
        page.mentions.push({
          text: node.value,
          line,
          range: [node.position?.start.offset ?? 0, node.position?.end.offset ?? 0],
          href: parents.find((parent): parent is Link => parent.type === "link")?.url,
        });
        return undefined;
      default:
        return undefined;
    }
  });
  return page;
}

/** Every page of the site, in the order of their paths. */
export function readPages(root: string): Page[] {
  return globSync("**/*.mdx", { cwd: join(root, CONTENT) })
    .toSorted()
    .map((path) => readPage(root, path));
}

/** Every URL of the site: its pages, with the anchors on each. */
export const urlsOf = (pages: readonly Page[]): Record<string, string[]> =>
  Object.fromEntries(
    pages.map(({ url, headings }) => [url, headings.flatMap(({ id }) => (id ? [id] : []))]),
  );

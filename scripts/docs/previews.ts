/**
 * Checks that a live preview runs what the code beside it says. When both render the same component
 * of `@cropskit/ui`, both have to pass it the same props. The values may differ, because a demo can
 * let a visitor choose them.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseSync, Visitor } from "rolldown/utils";
import { isExample } from "./blocks.ts";
import type { CodeBlock, Page } from "./site.ts";

const COMPONENTS = "apps/web/src/components";
const LIST = `${COMPONENTS}/example-preview.tsx`;

/** Keeps a demo's dialog inside the page, which is no concern of the code that it stands for. */
const DEMO_ONLY = "portalContainer";

type Use = { props: Set<string>; line: number };

/** Each component of `@cropskit/ui` that some code renders, with every prop that it gets there. */
function usesIn(file: string, code: string): Map<string, Use> {
  const names = new Map<string, string>();
  const uses = new Map<string, Use>();
  // Without a syntax tree there is nothing to compare, and the examples check reports the error.
  const { program } = parseSync(file, code, { lang: "tsx" });
  new Visitor({
    ImportDeclaration({ source, specifiers }) {
      if (source.value !== "@cropskit/ui") return;
      for (const specifier of specifiers)
        if (specifier.type === "ImportSpecifier" && specifier.imported.type === "Identifier")
          names.set(specifier.local.name, specifier.imported.name);
    },
    JSXOpeningElement({ name: tag, attributes, start }) {
      const name = tag.type === "JSXIdentifier" ? names.get(tag.name) : undefined;
      if (name === undefined) return;
      const use = uses.get(name) ?? {
        props: new Set(),
        line: code.slice(0, start).split("\n").length,
      };
      for (const attribute of attributes)
        if (attribute.type === "JSXAttribute" && attribute.name.type === "JSXIdentifier")
          use.props.add(attribute.name.name);
      uses.set(name, use);
    },
  }).visit(program);
  return uses;
}

/** The file of each demo, by the name that a page calls it. */
function readDemos(root: string): Map<string, string> {
  if (!existsSync(join(root, LIST))) return new Map();
  const entries = readFileSync(join(root, LIST), "utf8").matchAll(
    /"?([\w-]+)"?: \{\s*Demo: lazy\(\(\) => import\("\.\/([\w/-]+)"\)\)/g,
  );
  return new Map(
    [...entries].map(([, name = "", path = ""]) => [name, `${COMPONENTS}/${path}.tsx`]),
  );
}

function compare(block: CodeBlock, demo: string, live: ReadonlyMap<string, Use>): string[] {
  return [...usesIn(block.file, block.code)].flatMap(([name, shown]) => {
    const { props } = live.get(name) ?? {};
    // The demo may render it through a component of its own.
    if (!props) return [];
    const at = `${block.file}:${block.line + shown.line - 1} <${name}>`;
    const missing = [...props].filter((prop) => prop !== DEMO_ONLY && !shown.props.has(prop));
    const extra = [...shown.props].filter((prop) => !props.has(prop));
    return [
      ...missing.map((prop) => `${at} lacks \`${prop}\`, which its preview "${demo}" has`),
      ...extra.map((prop) => `${at} has \`${prop}\`, which its preview "${demo}" lacks`),
    ];
  });
}

export function checkPreviews(root: string, pages: readonly Page[]): string[] {
  const demos = readDemos(root);
  return pages
    .flatMap(({ blocks }) => blocks.filter(isExample))
    .flatMap((block) => {
      const { preview, file, line } = block;
      if (preview === undefined) return [];
      const demo = demos.get(preview);
      if (demo === undefined) return [`${file}:${line} ${LIST} has no preview "${preview}"`];
      return compare(block, preview, usesIn(demo, readFileSync(join(root, demo), "utf8")));
    });
}

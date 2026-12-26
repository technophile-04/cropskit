/**
 * Checks that a live preview runs what the code beside it says. When both render the same component
 * of `@cropskit/ui`, each one in the demo has to get the same props as one in the code. The values may
 * differ, because a demo can let a visitor choose them.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseSync, Visitor } from "rolldown/utils";
import { isExample } from "./blocks.ts";
import type { CodeBlock, Page } from "./site.ts";

const PREVIEWS_FILE = "apps/web/src/components/example-preview.tsx";

/** Keeps a demo's dialog inside the page, which is no concern of the code that it stands for. */
const DEMO_ONLY = "portalContainer";

type Handlers = ConstructorParameters<typeof Visitor>[0];
type NodeOf<Type extends keyof Handlers> = Parameters<NonNullable<Handlers[Type]>>[0];

/** The name of a property, unless it is only known when the code runs. */
function keyOf({ key, computed }: NodeOf<"Property">): string | undefined {
  if (key.type === "Literal") return String(key.value);
  return key.type === "Identifier" && !computed ? key.name : undefined;
}

/** One place that renders a component. */
type Use = {
  name: string;
  /** As `file:line`. */
  at: string;
  props: Set<string>;
  /** Whether it also gets props that only the running code knows. */
  isOpen: boolean;
};

/** Adds what `{...value}` passes. Says whether that is all there is to know. */
function addSpread(value: NodeOf<"JSXSpreadAttribute">["argument"], props: Set<string>): boolean {
  if (value.type !== "ObjectExpression") return false;
  return value.properties
    .map((property) => {
      if (property.type === "SpreadElement") return addSpread(property.argument, props);
      const key = keyOf(property);
      if (key !== undefined) props.add(key);
      return key !== undefined;
    })
    .every(Boolean);
}

/** Every place in some code that renders a component of `@cropskit/ui`. */
function usesIn({ file, line, language, code }: Omit<CodeBlock, "meta" | "entry" | "preview">) {
  const names = new Map<string, string>();
  const namespaces = new Set<string>();
  const uses: Use[] = [];
  const nameOf = (tag: NodeOf<"JSXOpeningElement">["name"]): string | undefined => {
    if (tag.type === "JSXIdentifier") return names.get(tag.name);
    if (tag.type !== "JSXMemberExpression" || tag.object.type !== "JSXIdentifier") return undefined;
    return namespaces.has(tag.object.name) ? tag.property.name : undefined;
  };
  // Code that does not parse has no uses, and the examples check reports it.
  const { program } = parseSync(file, code, { lang: language === "ts" ? "ts" : "tsx" });
  new Visitor({
    ImportDeclaration({ source, specifiers }) {
      if (source.value !== "@cropskit/ui" && !source.value.startsWith("@cropskit/ui/")) return;
      for (const specifier of specifiers) {
        if (specifier.type === "ImportNamespaceSpecifier") namespaces.add(specifier.local.name);
        if (specifier.type === "ImportSpecifier" && specifier.imported.type === "Identifier")
          names.set(specifier.local.name, specifier.imported.name);
      }
    },
    JSXOpeningElement({ name: tag, attributes, start }) {
      const name = nameOf(tag);
      if (name === undefined) return;
      const at = `${file}:${line + code.slice(0, start).split("\n").length - 1}`;
      const use: Use = { name, at, props: new Set(), isOpen: false };
      for (const attribute of attributes)
        if (attribute.type === "JSXSpreadAttribute")
          use.isOpen = !addSpread(attribute.argument, use.props) || use.isOpen;
        else if (attribute.name.type === "JSXIdentifier") use.props.add(attribute.name.name);
      uses.push(use);
    },
  }).visit(program);
  return uses;
}

const listOf = (props: readonly string[]): string => props.map((prop) => `\`${prop}\``).join(", ");

/** What keeps `shown` from being the code of `live`. */
function difference(shown: Use, live: Use): { count: number; text: string } {
  const lacks = [...live.props].filter((prop) => prop !== DEMO_ONLY && !shown.props.has(prop));
  const has = [...shown.props].filter((prop) => !live.props.has(prop));
  const text = [
    ...(lacks.length > 0 ? [`lacks ${listOf(lacks)}`] : []),
    ...(has.length > 0 ? [`has ${listOf(has)}`] : []),
  ].join(" and ");
  return { count: lacks.length + has.length, text };
}

function compare(shown: readonly Use[], live: readonly Use[]): string[] {
  return live.flatMap((use) => {
    const candidates = shown.filter(({ name }) => name === use.name);
    // The demo may well show more than the code does.
    if (candidates.length === 0) return [];
    const open = [use, ...candidates].filter(({ isOpen }) => isOpen);
    if (open.length > 0)
      return open.map(
        ({ at, name }) =>
          `${at} <${name}> spreads props that nobody can read here. Write them out, or spread an object literal`,
      );
    const [closest] = candidates
      .map((candidate) => ({ candidate, ...difference(candidate, use) }))
      .toSorted((a, b) => a.count - b.count);
    if (!closest || closest.count === 0) return [];
    const { candidate, text } = closest;
    return [
      `${candidate.at} <${use.name}> ${text}, unlike ${use.at}. Give both the same props (only a demo may add \`${DEMO_ONLY}\`)`,
    ];
  });
}

/** The file of each demo in `PREVIEWS`, by the name of its preview. */
function readDemoFiles(root: string): Map<string, string | undefined> {
  const files = new Map<string, string | undefined>();
  if (!existsSync(join(root, PREVIEWS_FILE))) return files;
  const { program } = parseSync(PREVIEWS_FILE, readFileSync(join(root, PREVIEWS_FILE), "utf8"));
  const imports: { path: string; start: number }[] = [];
  new Visitor({
    ImportExpression({ source, start }) {
      if (source.type === "Literal" && typeof source.value === "string")
        imports.push({ path: source.value, start });
    },
  }).visit(program);
  new Visitor({
    VariableDeclarator({ id, init }) {
      if (id.type !== "Identifier" || id.name !== "PREVIEWS") return;
      if (init?.type !== "ObjectExpression") return;
      for (const entry of init.properties) {
        const name = entry.type === "Property" ? keyOf(entry) : undefined;
        if (name === undefined) continue;
        const found = imports.find(({ start }) => start > entry.start && start < entry.end);
        files.set(name, found && `${join(dirname(PREVIEWS_FILE), found.path)}.tsx`);
      }
    },
  }).visit(program);
  return files;
}

export function checkPreviews(root: string, pages: readonly Page[]): string[] {
  const demoFiles = readDemoFiles(root);
  const problems = pages.flatMap((page) =>
    page.blocks.filter(isExample).flatMap((block) => {
      if (!block.preview) return [];
      const { name, line } = block.preview;
      const at = `${page.file}:${line}`;
      if (name === undefined)
        return [`${at} <ExamplePreview> needs its demo as a string, such as demo="quick-start"`];
      if (!demoFiles.has(name))
        return [
          `${at} there is no preview "${name}". Add it to PREVIEWS in ${PREVIEWS_FILE}, or correct the name`,
        ];
      const file = demoFiles.get(name);
      if (file === undefined)
        return [
          `${PREVIEWS_FILE} has to load "${name}" as Demo: lazy(() => import("./docs-demos/…"))`,
        ];
      if (!existsSync(join(root, file)))
        return [
          `${PREVIEWS_FILE} imports ${file} for "${name}", which does not exist. Add it, or correct the path`,
        ];
      const code = readFileSync(join(root, file), "utf8");
      return compare(usesIn(block), usesIn({ file, line: 1, language: "tsx", code }));
    }),
  );
  return [...new Set(problems)];
}

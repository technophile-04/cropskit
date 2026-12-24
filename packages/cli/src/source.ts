import { readdirSync, readFileSync } from "node:fs";
import { basename, join, relative, sep } from "node:path";
import {
  type CallExpression,
  type JSXOpeningElement,
  type Node,
  type ObjectExpression,
  parseSync,
  type Program,
  visitorKeys,
} from "oxc-parser";

/** What one source file says about its wallet setup. */
export type Source = {
  /** Relative to the project, with forward slashes. */
  file: string;
  /** Set when the file could not be parsed. Nothing else is known about it then. */
  isUnreadable: boolean;
  /** It starts with `"use client"`. */
  isClient: boolean;
  /** The packages and files that load together with this one. Types are left out. */
  imports: readonly string[];
  /** Some file loads this one with `import()`, and none with a plain `import`. */
  isLazy: boolean;
  /** Each `createConfig` of `wagmi`. */
  configs: readonly { hasSsr: boolean; extensionConnectors: number }[];
  /** Each `<WagmiProvider>` of `wagmi`: whether it reconnects wallets by itself. */
  providers: readonly { reconnects: boolean }[];
  /** A Content Security Policy in it lets every inline script run. */
  allowsInlineScripts: boolean;
  /** The stylesheets that it imports into a layer. */
  layered: readonly string[];
  /** A `*` rule outside every layer sets something that components set too. */
  hasOpenReset: boolean;
  /** It puts the layer of cropskit after `base`, the reset of Tailwind. */
  ordersLayers: boolean;
};

const NO_STYLES = { layered: [], hasOpenReset: false, ordersLayers: false };

const SKIPPED = new Set("node_modules dist build out coverage public".split(" "));
/** A syntax error in a file that says none of these words is no news to someone who runs doctor. */
const RELEVANT = /wagmi|cropskit|rainbow|walletconnect/i;
const WAGMI = /^(?:wagmi|@wagmi\/core)$/;
const WAGMI_CONNECTORS = /^(?:wagmi|@wagmi\/core|@wagmi\/connectors)(?:\/connectors)?$/;

function* filesIn(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || SKIPPED.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* filesIn(path);
    else if (/\.(?:[cm]?[jt]sx?|css)$/.test(path) && !/\.d\.[cm]?ts$/.test(path)) yield path;
  }
}

function* nodesIn(node: Node): Generator<Node> {
  yield node;
  for (const key of visitorKeys[node.type] ?? [])
    for (const child of [Reflect.get(node, key)].flat()) if (child) yield* nodesIn(child);
}

const isType = (kind: string | undefined, specifiers: readonly object[] = []): boolean =>
  kind === "type" ||
  (specifiers.length > 0 &&
    specifiers.every((specifier) =>
      ["importKind", "exportKind"].some((key) => Reflect.get(specifier, key) === "type"),
    ));

function importsOf(program: Program): string[] {
  return program.body.flatMap((statement) => {
    switch (statement.type) {
      case "ImportDeclaration":
        return isType(statement.importKind, statement.specifiers) ? [] : [statement.source.value];
      case "ExportAllDeclaration":
        return isType(statement.exportKind) ? [] : [statement.source.value];
      case "ExportNamedDeclaration":
        return !statement.source || isType(statement.exportKind, statement.specifiers)
          ? []
          : [statement.source.value];
      default:
        return [];
    }
  });
}

/** What the names in a file stand for, such as `create` for `createConfig` of `wagmi`. */
function namesOf(program: Program): Map<string, { name: string; from: string }> {
  const names = new Map<string, { name: string; from: string }>();
  for (const statement of program.body) {
    if (statement.type !== "ImportDeclaration") continue;
    for (const specifier of statement.specifiers)
      if (specifier.type === "ImportSpecifier" && specifier.imported.type === "Identifier")
        names.set(specifier.local.name, {
          name: specifier.imported.name,
          from: statement.source.value,
        });
  }
  return names;
}

/** The value of an object's property, or `undefined` if it has none. */
function propertyOf(object: ObjectExpression, name: string): Node | undefined {
  for (const property of object.properties)
    if (property.type === "Property" && property.key.type === "Identifier")
      if (property.key.name === name) return property.value;
  return undefined;
}

function providerOf({ attributes }: JSXOpeningElement): Source["providers"][number] {
  for (const attribute of attributes) {
    if (attribute.type === "JSXSpreadAttribute") return { reconnects: false };
    if (attribute.name.name !== "reconnectOnMount") continue;
    const value =
      attribute.value?.type === "JSXExpressionContainer" ? attribute.value.expression : undefined;
    return {
      reconnects: value === undefined || (value.type === "Literal" && value.value === true),
    };
  }
  return { reconnects: true };
}

/** A nonce, a hash or `strict-dynamic` makes browsers ignore `'unsafe-inline'`. */
function allowsInlineScripts(policy: string): boolean {
  const [, sources = ""] = /\bscript-src(?:-elem)?\s([^;]*)/.exec(policy) ?? [];
  return (
    sources.includes("'unsafe-inline'") && !/'(?:nonce-|sha\d+-|strict-dynamic')/.test(sources)
  );
}

type Code = Omit<Source, "isLazy"> & {
  /** What it loads with `import()`. */
  lazy: string[];
};

function readCode(file: string, text: string): Code {
  const { program, errors } = parseSync(file, text);
  const nodes = errors.length > 0 ? [] : [...nodesIn(program)];
  const names = namesOf(program);
  const isNamed = (local: string, from: RegExp, ...wanted: string[]): boolean => {
    const found = names.get(local);
    return found !== undefined && from.test(found.from) && wanted.includes(found.name);
  };

  /** Follows a name to the constant in the same file that it stands for. */
  const resolveName = (node: Node | undefined): Node | undefined => {
    if (node?.type !== "Identifier") return node;
    for (const other of nodes)
      if (other.type === "VariableDeclarator" && other.id.type === "Identifier")
        if (other.id.name === node.name) return other.init ?? undefined;
    return undefined;
  };

  function configOf({ arguments: [options] }: CallExpression): Source["configs"][number] {
    if (options?.type !== "ObjectExpression") return { hasSsr: true, extensionConnectors: 0 };
    const ssr = propertyOf(options, "ssr");
    const isSpread = options.properties.some(({ type }) => type === "SpreadElement");
    const connectors = resolveName(propertyOf(options, "connectors"));
    return {
      // Only what is plain to see counts. The value may also come from elsewhere.
      hasSsr: ssr ? !(ssr.type === "Literal" && ssr.value === false) : isSpread,
      extensionConnectors: [...(connectors ? nodesIn(connectors) : [])].filter(
        (node) =>
          node.type === "CallExpression" &&
          node.callee.type === "Identifier" &&
          isNamed(node.callee.name, WAGMI_CONNECTORS, "injected", "metaMask"),
      ).length,
    };
  }

  return {
    file,
    isUnreadable: errors.length > 0 && RELEVANT.test(text),
    isClient: program.body.some(
      (statement) => "directive" in statement && statement.directive === "use client",
    ),
    imports: errors.length > 0 ? [] : importsOf(program),
    lazy: nodes.flatMap((node) =>
      node.type === "ImportExpression" && node.source.type === "Literal"
        ? [String(node.source.value)]
        : [],
    ),
    configs: nodes.flatMap((node) =>
      node.type === "CallExpression" &&
      node.callee.type === "Identifier" &&
      isNamed(node.callee.name, WAGMI, "createConfig")
        ? [configOf(node)]
        : [],
    ),
    providers: nodes.flatMap((node) =>
      node.type === "JSXOpeningElement" &&
      node.name.type === "JSXIdentifier" &&
      isNamed(node.name.name, WAGMI, "WagmiProvider")
        ? [providerOf(node)]
        : [],
    ),
    allowsInlineScripts: nodes.some(
      (node) =>
        (node.type === "Literal" &&
          typeof node.value === "string" &&
          allowsInlineScripts(node.value)) ||
        (node.type === "TemplateElement" && allowsInlineScripts(node.value.raw)),
    ),
    ...NO_STYLES,
  };
}

/** What a rule for the kit's own elements sets as well. `box-sizing` and the like do no harm. */
const SET_BY_COMPONENTS =
  /^(?:all|background|border|color|display|font|line-height|margin|padding)\b/;

function hasOpenReset(css: string): boolean {
  /** What the braces around the current place belong to: selectors and at-rules. */
  const around: string[] = [];
  for (const [, text = "", mark] of css.matchAll(/([^{};]*)([{};])/g)) {
    const part = text.trim();
    const selectors = around.at(-1)?.split(",") ?? [];
    if (
      mark !== "{" &&
      selectors.some((selector) => selector.trim() === "*") &&
      SET_BY_COMPONENTS.test(part) &&
      !around.some((outer) => outer.startsWith("@layer"))
    )
      return true;
    if (mark === "{") around.push(part);
    if (mark === "}") around.pop();
  }
  return false;
}

function readStyles(file: string, text: string): Code {
  const css = text.replaceAll(/\/\*[\s\S]*?\*\//g, "");
  const imports = [...css.matchAll(/@import\s+(?:url\(\s*)?["']([^"']+)["']\s*\)?(\s*layer\b)?/g)];
  return {
    file,
    isUnreadable: false,
    isClient: false,
    imports: imports.map(([, from = ""]) => from),
    lazy: [],
    configs: [],
    providers: [],
    allowsInlineScripts: false,
    layered: imports.flatMap(([, from = "", layer]) => (layer ? [from] : [])),
    hasOpenReset: hasOpenReset(css.replaceAll(/"[^"\n]*"|'[^'\n]*'/g, '""')),
    ordersLayers: /@layer[^;{}]*\bbase\b[^;{}]*\bcropskit\b[^;{}]*;/.test(css),
  };
}

const isLocal = (from: string): boolean => /^(?:\.|[@~#]\/)/.test(from);
/** `./wallets/index.ts` and `@/wallets` are likely to be the same module. */
export const moduleName = (path: string): string =>
  basename(path.replace(/\.[cm]?[jt]sx?$/, "").replace(/\/index$/, ""));

/** Reads every source file below a directory that has to do with wallets. */
export function readSources(dir: string): Source[] {
  const files = [...filesIn(dir)].map((path) => {
    const text = readFileSync(path, "utf8");
    const file = relative(dir, path).split(sep).join("/");
    return path.endsWith(".css") ? readStyles(file, text) : readCode(file, text);
  });
  const loaded = (key: "lazy" | "imports"): Set<string> =>
    new Set(files.flatMap((file) => file[key].filter(isLocal).map(moduleName)));
  const [lazily, plainly] = [loaded("lazy"), loaded("imports")];
  return files
    .map((file) => {
      const name = moduleName(file.file);
      return { ...file, isLazy: lazily.has(name) && !plainly.has(name) };
    })
    .toSorted((a, b) => a.file.localeCompare(b.file));
}

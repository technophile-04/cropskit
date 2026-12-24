import { dirname, resolve } from "node:path";
import { definePlugin, defineRule, type ESTree } from "vite-plus/lint/plugins";

const AMBIENT_GLOBALS = new Set([
  "window",
  "document",
  "localStorage",
  "sessionStorage",
  "setTimeout",
  "setInterval",
]);
/** Objects whose `now` reads the clock. */
const CLOCKS = new Set(["Date", "performance"]);
const GLOBAL_OBJECTS = new Set(["globalThis", "self"]);
const TYPE_WRAPPERS = new Set([
  "TSAsExpression",
  "TSNonNullExpression",
  "TSSatisfiesExpression",
  "TSTypeAssertion",
  "ParenthesizedExpression",
]);

type Access = { name: string; node: ESTree.Node };

function staticKey(key: ESTree.Node, computed: boolean): string | undefined {
  if (key.type === "Identifier" && !computed) return key.name;
  if (key.type === "Literal" && typeof key.value === "string") return key.value;
  return undefined;
}

/** The outermost node that still has the value of `node`, looking through type casts. */
function withoutCasts(node: ESTree.Node): ESTree.Node {
  let value = node;
  while (value.parent && TYPE_WRAPPERS.has(value.parent.type)) value = value.parent;
  return value;
}

/** Properties read off `node`, by member access or by destructuring. */
function propertiesReadFrom(node: ESTree.Node): Access[] {
  const value = withoutCasts(node);
  const { parent } = value;
  if (parent?.type === "MemberExpression" && parent.object === value) {
    const name = staticKey(parent.property, parent.computed);
    return name === undefined ? [] : [{ name, node: parent }];
  }
  if (parent?.type === "VariableDeclarator" && parent.id.type === "ObjectPattern")
    return parent.id.properties.flatMap((property) => {
      if (property.type !== "Property") return [];
      const name = staticKey(property.key, property.computed);
      return name === undefined ? [] : [{ name, node: property }];
    });
  return [];
}

/** `Date()` and `new Date()`, which read the clock. `new Date(ms)` does not. */
function currentDates(node: ESTree.Node): Access[] {
  const callee = withoutCasts(node);
  const { parent } = callee;
  if (parent?.type === "CallExpression" && parent.callee === callee)
    return [{ name: "Date()", node: parent }];
  if (parent?.type === "NewExpression" && parent.callee === callee && parent.arguments.length === 0)
    return [{ name: "new Date()", node: parent }];
  return [];
}

/** Every way `access` (a global, or a property of the global object) reaches ambient state. */
function ambientReads(access: Access): Access[] {
  if (AMBIENT_GLOBALS.has(access.name)) return [access];
  if (GLOBAL_OBJECTS.has(access.name)) return propertiesReadFrom(access.node).flatMap(ambientReads);
  if (!CLOCKS.has(access.name)) return [];
  const clockReads = propertiesReadFrom(access.node)
    .filter(({ name }) => name === "now")
    .map(({ node }) => ({ name: `${access.name}.now()`, node }));
  return access.name === "Date" ? [...clockReads, ...currentDates(access.node)] : clockReads;
}

/** Keeps `@cropskit/core` deterministic: browser state and the clock arrive through an injected env. */
const noAmbientEnv = defineRule({
  meta: {
    type: "problem",
    messages: {
      ambient:
        "`{{name}}` is off-limits in @cropskit/core. Take it from the injected env; only `src/env-browser.ts` may read the real one.",
    },
  },
  create(context) {
    return {
      Program(program) {
        const globalScope = context.sourceCode.getScope(program);
        // Known builtins such as `Date` resolve to a definition-less variable; the rest stay unresolved.
        const builtins = globalScope.variables.filter((variable) => variable.defs.length === 0);
        const globalReferences = [
          ...globalScope.through,
          ...builtins.flatMap((variable) => variable.references),
        ];
        for (const { identifier } of globalReferences)
          for (const { name, node } of ambientReads({ name: identifier.name, node: identifier }))
            context.report({ node, messageId: "ambient", data: { name } });
      },
    };
  },
});

const PACKAGE_FILE = /^(?<root>.*\/packages\/[^/]+)\/(?<area>src|test)\//;
const PRIVATE_SUBPATH = /^@cropskit\/[^/]+\/(?:src|dist|test)(?:\/|$)/;

/** Keeps packages, and every package's tests, on the public entries of the others. */
const noInternalImports = defineRule({
  meta: {
    type: "problem",
    messages: {
      internal:
        "`{{specifier}}` is internal to another package. Import what `@cropskit/*` exports publicly; if that is not enough, export it.",
    },
  },
  create(context) {
    const { root, area } = PACKAGE_FILE.exec(context.filename)?.groups ?? {};
    if (root === undefined) return {};

    const isInternal = (specifier: string): boolean => {
      if (PRIVATE_SUBPATH.test(specifier)) return true;
      if (!specifier.startsWith(".")) return false;
      const target = resolve(dirname(context.filename), specifier);
      // Tests stand outside the package: its own source is as private to them as anyone else's.
      return (
        !target.startsWith(`${root}/`) || (area === "test" && target.startsWith(`${root}/src/`))
      );
    };
    const check = (node: ESTree.Node): void => {
      const source = "source" in node ? node.source : null;
      if (source?.type !== "Literal" || typeof source.value !== "string") return;
      if (isInternal(source.value))
        context.report({ node: source, messageId: "internal", data: { specifier: source.value } });
    };
    return {
      ImportDeclaration: check,
      ExportAllDeclaration: check,
      ExportNamedDeclaration: check,
      ImportExpression: check,
    };
  },
});

const WALLET_BRAND = /metamask|rainbow|coinbase|phantom|rabby/i;

/** Keeps core and react neutral: a wallet is known by its `rdns` and by what it can do. */
const noWalletBrands = defineRule({
  meta: {
    type: "problem",
    messages: {
      brand:
        "Wallet brands stay out of core and react, but this names one: `{{text}}`. Use the wallet's `rdns`, metadata or capabilities.",
    },
  },
  create(context) {
    const check = (node: ESTree.Node, text: string): void => {
      if (WALLET_BRAND.test(text)) context.report({ node, messageId: "brand", data: { text } });
    };
    return {
      Identifier: (node) => check(node, node.name),
      JSXIdentifier: (node) => check(node, node.name),
      JSXText: (node) => check(node, node.value),
      Literal: (node) => check(node, String(node.value)),
      TemplateElement: (node) => check(node, node.value.raw),
    };
  },
});

export default definePlugin({
  meta: { name: "cropskit" },
  rules: {
    "no-ambient-env": noAmbientEnv,
    "no-internal-imports": noInternalImports,
    "no-wallet-brands": noWalletBrands,
  },
});

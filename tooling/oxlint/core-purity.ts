import { definePlugin, defineRule, type ESTree } from "vite-plus/lint/plugins";

const BROWSER_GLOBALS = new Set(["window", "document", "localStorage", "sessionStorage"]);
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

/** Properties read off `node`, by member access or by destructuring, looking through type casts. */
function propertiesReadFrom(node: ESTree.Node): Access[] {
  let value = node;
  while (value.parent && TYPE_WRAPPERS.has(value.parent.type)) value = value.parent;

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

/** Every way `access` (a global, or a property of the global object) reaches ambient state. */
function ambientReads(access: Access): Access[] {
  if (BROWSER_GLOBALS.has(access.name)) return [access];
  if (GLOBAL_OBJECTS.has(access.name)) return propertiesReadFrom(access.node).flatMap(ambientReads);
  if (access.name === "Date")
    return propertiesReadFrom(access.node)
      .filter(({ name }) => name === "now")
      .map(({ node }) => ({ name: "Date.now()", node }));
  return [];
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

export default definePlugin({
  meta: { name: "cropskit" },
  rules: { "no-ambient-env": noAmbientEnv },
});

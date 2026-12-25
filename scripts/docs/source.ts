/** Reads the text that the site's own TypeScript holds: what JSX shows, and every string. */
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseAst } from "rolldown/parseAst";

/** Text that a reader sees as one, such as an element with its inline children. */
export type Run = {
  /** With entities decoded, and `…` for what only the running site knows. */
  text: string;
  /** Whether it is in `<code>` or the like. */
  isCode: boolean;
  /** Whether it is in a table cell. */
  isCell: boolean;
  /** Each part as the source has it, and where. */
  parts: { raw: string; line: number }[];
};
export type SourceFile = { file: string; runs: Run[] };

export const CODE_ELEMENTS: ReadonlySet<string> = new Set(["code", "kbd", "pre", "samp"]);
const CELLS = new Set(["td", "th"]);
/** They continue the text around them. */
const INLINE = new Set(["a", "b", "em", "i", "mark", "span", "strong", "tspan", "var"]);

const ENTITIES: Record<string, string> = { amp: "&", gt: ">", lt: "<", nbsp: " ", quot: '"' };
const decode = (text: string): string =>
  text.replaceAll(/&(\w+);/g, (entity, name: string) => ENTITIES[name] ?? entity);

type Node = { type: string; start: number; end: number; [key: string]: unknown };
type Place = Pick<Run, "isCode" | "isCell">;

const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && "type" in value && typeof value.type === "string";
const nodesIn = (value: unknown): Node[] =>
  (Array.isArray(value) ? value : [value]).filter((item) => isNode(item));

function runsOf(file: string, source: string): Run[] {
  const runs: Run[] = [];
  const start = (place: Place): Run => {
    const run = { ...place, text: "", parts: [] };
    runs.push(run);
    return run;
  };
  const add = (run: Run, node: Node, text: string): void => {
    run.text += text;
    const raw = source.slice(node.start, node.end);
    run.parts.push({ raw, line: source.slice(0, node.start).split("\n").length });
  };

  /** Adds a string to `run`. Says whether the node was one. */
  function addString(node: Node, run: Run): boolean {
    if (node.type === "Literal" && typeof node["value"] === "string") {
      add(run, node, node["value"]);
      return true;
    }
    if (node.type !== "TemplateLiteral") return false;
    for (const [index, quasi] of nodesIn(node["quasis"]).entries()) {
      const raw = source.slice(quasi.start, quasi.end).replaceAll(/^[`}]|(?:`|\$\{)$/g, "");
      add(run, quasi, (index > 0 ? "…" : "") + raw);
    }
    for (const expression of nodesIn(node["expressions"])) visit(expression, run);
    return true;
  }

  function visitChildren(node: Node, run: Run): void {
    for (const child of nodesIn(node["children"])) {
      if (child.type === "JSXText")
        add(run, child, decode(source.slice(child.start, child.end)).replaceAll(/\s*\n\s*/g, " "));
      else if (child.type === "JSXExpressionContainer") {
        const [expression] = nodesIn(child["expression"]);
        if (!expression || expression.type === "JSXEmptyExpression") continue;
        if (addString(expression, run)) continue;
        run.text += "…";
        visit(expression, run);
      } else visitElement(child, run);
    }
  }

  function visitElement(node: Node, around: Run | undefined): void {
    const [opening] = nodesIn(node["openingElement"]);
    const [tag] = nodesIn(opening?.["name"]);
    const name = typeof tag?.["name"] === "string" ? tag["name"] : "";
    for (const attribute of nodesIn(opening?.["attributes"])) visit(attribute, undefined);
    if (around && (INLINE.has(name) || node.type === "JSXFragment")) {
      visitChildren(node, around);
      return;
    }
    if (around) around.text += "\n";
    visitChildren(
      node,
      start({
        isCode: CODE_ELEMENTS.has(name) || around?.isCode === true,
        isCell: CELLS.has(name) || around?.isCell === true,
      }),
    );
  }

  /** `around` is the element that shows the node's value. */
  function visit(node: Node, around: Run | undefined): void {
    if (node.type === "JSXElement" || node.type === "JSXFragment") {
      visitElement(node, around);
    } else if (node.type === "TemplateLiteral" || node.type === "Literal") {
      const { isCode = false, isCell = false } = around ?? {};
      addString(node, start({ isCode, isCell }));
    } else {
      for (const child of Object.values(node).flatMap((value) => nodesIn(value)))
        visit(child, around);
    }
  }

  const program: unknown = parseAst(source, { lang: file.endsWith("x") ? "tsx" : "ts" }, file);
  for (const node of nodesIn(program)) visit(node, undefined);
  return runs.filter(({ text }) => text.trim() !== "");
}

/** Every TypeScript file of the site, in the order of their paths. */
export const readSource = (root: string): SourceFile[] =>
  globSync("apps/web/src/**/*.{ts,tsx}", { cwd: root })
    .toSorted()
    .map((file) => ({ file, runs: runsOf(file, readFileSync(join(root, file), "utf8")) }));

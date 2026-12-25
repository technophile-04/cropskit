/**
 * Typechecks every TypeScript block of the site against the packages' source.
 *
 * - A block with `title="path"` is that file. The titled blocks of one page can import each other.
 * - Any other block is a module of its own.
 * - A `signature` block must declare its entry exactly as the package does. With `loose`, it may
 *   leave out types that the package does not export.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { CodeBlock, Page } from "./site.ts";

const tsc = resolve(import.meta.dirname, "../../node_modules/.bin/tsc");

/** Types from elsewhere that a signature may use without importing them. */
const EXTERNAL: Record<string, readonly string[]> = {
  "@wagmi/core": [
    "Config",
    "Connector",
    "CreateConnectorFn",
    "SendCallsParameters",
    "SendCallsReturnType",
    "Transport",
  ],
  "@base-ui/react/dialog": ["Dialog"],
  viem: ["Address", "Chain", "Client", "EIP1193Provider", "Hex"],
  react: ["ReactElement", "ReactNode"],
};

const HELPERS = [
  // Identical, not just assignable: a missing `?` or `readonly` counts.
  "type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;",
  // An intersection is as good as the object it amounts to.
  "type Flat<T> = T extends (...input: never) => unknown ? T : { [K in keyof T]: T[K] };",
  "type Same<A, B> = Equal<A, B> extends true ? true : Equal<Flat<A>, Flat<B>>;",
  "type Assignable<A, B> = [A, B] extends [B, A] ? true : false;",
];

/** Stands for a type parameter. It fits every constraint that our types have. */
const PROBE = "readonly [{ probe: 1 }]";

/** A generated file, and where in the docs its code comes from. */
type Source = {
  text: string;
  file: string;
  /** The line in the page of the first line of code. */
  line: number;
  /** Lines of the generated file before the code. */
  offset: number;
  length: number;
  entry?: string;
};

const lineCount = (code: string): number => code.split("\n").length;

export const isExample = ({ language }: CodeBlock): boolean => /^tsx?$/.test(language);
export const isSignature = ({ meta }: Pick<CodeBlock, "meta">): boolean =>
  /\bsignature\b/.test(meta);
export const titleOf = ({ meta }: Pick<CodeBlock, "meta">): string | undefined =>
  /\btitle="([^"]+)"/.exec(meta)?.[1];

function typeParameterCount(code: string, name: string): number {
  const start = code.search(new RegExp(`\\btype ${name}<`));
  if (start === -1) return 0;
  let depth = 0;
  let count = 1;
  for (const character of code.slice(code.indexOf("<", start))) {
    if ("<[({".includes(character)) depth += 1;
    if (">])}".includes(character)) depth -= 1;
    if (character === "," && depth === 1) count += 1;
    if (depth === 0) return count;
  }
  return count;
}

/** What to compare: the type itself, or the type of a value. */
function comparisons(code: string, name: string): string[] | undefined {
  const [, kind] = new RegExp(`^(function|const|type|class) ${name}\\b`, "m").exec(code) ?? [];
  if (kind === undefined) return undefined;
  if (kind === "function" || kind === "const") return [`typeof Doc.${name}, typeof Real.${name}`];
  const count = typeParameterCount(code, name);
  const parameters =
    count === 0 ? "" : `<${Array.from({ length: count }, () => PROBE).join(", ")}>`;
  const type = `Doc.${name}${parameters}, Real.${name}${parameters}`;
  if (kind === "type") return [type];
  const constructed = ["Doc", "Real"].map(
    (from) => `ConstructorParameters<typeof ${from}.${name}>`,
  );
  return [type, constructed.join(", ")];
}

/** Imports of the names that a signature uses without saying where they are from. */
export function signatureImports(code: string, specifiers: ReadonlyMap<string, string>): string[] {
  const used = new Set(code.match(/\b[A-Za-z_]\w*\b/g));
  const declared = new Set(
    [...code.matchAll(/^(?:function|const|type|class) (\w+)/gm)].map(([, name = ""]) => name),
  );
  const external = Object.entries(EXTERNAL).flatMap(([from, names]) =>
    names.map((name) => [name, from] as const),
  );
  return [...external, ...specifiers]
    .filter(([name]) => used.has(name) && !declared.has(name))
    .map(([name, from]) => `import type { ${name} } from "${from}";`);
}

function signatureSource(
  page: Page,
  block: CodeBlock,
  specifiers: ReadonlyMap<string, string>,
): Source | undefined {
  const { entry = "", code, line } = block;
  const compared = comparisons(code, entry);
  if (!compared) return undefined;
  const head = [
    ...signatureImports(code, specifiers),
    `import type * as Real from "${page.specifier}";`,
    ...HELPERS,
    "declare namespace Doc {",
  ];
  const relation = /\bloose\b/.test(block.meta) ? "Assignable" : "Same";
  const checks = compared.map(
    (pair, index) => `export const same${index}: ${relation}<${pair}> = true;`,
  );
  const text = [...head, code, "}", ...checks].join("\n");
  return { text, file: page.file, line, offset: head.length, length: lineCount(code), entry };
}

/** What the examples compile with, on top of `tsconfig.base.json`. */
export const exampleOptions = (root: string): Record<string, unknown> => ({
  skipLibCheck: true,
  declaration: false,
  isolatedDeclarations: false,
  jsx: "react-jsx",
  types: ["node"],
  // The blocks that `shadcn add` copies into an app.
  paths: { "@/components/cropskit-*": [join(root, "registry/cropskit-*")] },
});

/** `ambient.d.ts`, for what a bundler lets an example import. */
export const AMBIENT = 'declare module "*.css";\n';

function writeProject(root: string, dir: string, sources: ReadonlyMap<string, Source>): void {
  for (const [path, { text }] of sources) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  writeFileSync(join(dir, "ambient.d.ts"), AMBIENT);
  const tsconfig = {
    extends: join(root, "tsconfig.base.json"),
    compilerOptions: exampleOptions(root),
    include: ["ambient.d.ts", "examples"],
  };
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify(tsconfig));
}

/** The compiler's complaints, one string each, with paths relative to `workDir`. */
function compile(workDir: string): string[] {
  // Paths come out relative only if the compiler finds itself where it was told to be.
  const dir = realpathSync(workDir);
  const args = ["--noEmit", "--pretty", "false", "-p", dir];
  const { status, stdout, stderr, error } = spawnSync(tsc, args, {
    encoding: "utf8",
    cwd: dir,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (error) throw error;
  if (status !== 0 && stdout === "") throw new Error(stderr || `tsc exited with ${status}`);
  // Each starts at column 0; its explanation lines are indented.
  return stdout.split(/\n(?=\S)/).filter((diagnostic) => diagnostic.trim() !== "");
}

/** Problems with the site's examples, each starting with the page and line it is on. */
export function checkExamples(
  root: string,
  workDir: string,
  pages: readonly Page[],
  specifiers: ReadonlyMap<string, string>,
): string[] {
  const problems: string[] = [];
  const sources = new Map<string, Source>();
  for (const page of pages) {
    const { file } = page;
    const dir = join("examples", page.url.slice(1));
    for (const [index, block] of page.blocks.filter(isExample).entries()) {
      const { code, line } = block;
      if (isSignature(block)) {
        const source = signatureSource(page, block, specifiers);
        if (source) sources.set(join(dir, `signature-${index}.ts`), source);
        else problems.push(`${file}:${line} this signature does not declare \`${block.entry}\``);
        continue;
      }
      const path = join(dir, titleOf(block) ?? `block-${index}/example.${block.language}`);
      if (sources.has(path)) problems.push(`${file}:${line} the page has this file twice`);
      sources.set(path, { text: code, file, line, offset: 0, length: lineCount(code) });
    }
  }
  if (sources.size === 0) return problems;

  rmSync(join(workDir, "examples"), { recursive: true, force: true });
  writeProject(root, workDir, sources);
  for (const diagnostic of compile(workDir)) {
    const [, path = "", row = "", message = ""] =
      /^(.+?)\((\d+),\d+\): error (.*)$/s.exec(diagnostic.trimEnd()) ?? [];
    const source = sources.get(path);
    if (!source) {
      // Files that the examples import have checks of their own. Without a file, the project is broken.
      if (diagnostic.startsWith("error ")) problems.push(diagnostic.trim());
      continue;
    }
    const { file, line, offset, length, entry } = source;
    const position = Number(row) - offset;
    if (position >= 1 && position <= length)
      problems.push(`${file}:${line + position - 1} ${message}`);
    else problems.push(`${file}:${line} the signature of \`${entry}\` differs from the source`);
  }
  return [...new Set(problems)];
}

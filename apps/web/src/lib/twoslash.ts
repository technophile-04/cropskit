/**
 * Types on hover, in every TypeScript block. A block compiles as it does in `scripts/docs/examples.ts`:
 * a file of its page can import the others, and a signature knows the names that it uses. What that
 * takes is put in front of the code here, and Twoslash cuts it off again. Markdown never has it,
 * because Fumadocs writes that from the source of the page.
 */
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { transformerTwoslash, type TwoslashTypesCache } from "fumadocs-twoslash";
import type { Root } from "mdast";
import { isSignature, titleOf } from "../../../../scripts/docs/blocks";
import { AMBIENT, exampleOptions, signatureImports } from "../../../../scripts/docs/examples";
import { publicExports, specifiersOf } from "../../../../scripts/docs/exports";
import { codeBlocks, isTwoslash, metaOf, type Transformer } from "./code-blocks";

const web = resolve(import.meta.dirname, "../..");
const repo = resolve(web, "../..");
const cacheDir = join(web, "node_modules/.cache/twoslash");

let specifiers: Map<string, string> | undefined;
function knownSpecifiers(): Map<string, string> {
  if (specifiers) return specifiers;
  mkdirSync(cacheDir, { recursive: true });
  // A directory of its own, because other servers may be writing the same project right now.
  const workDir = mkdtempSync(join(cacheDir, "exports-"));
  try {
    specifiers = specifiersOf(publicExports(repo, workDir));
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
  return specifiers;
}

const signatureFile = (code: string): string =>
  [
    ...signatureImports(code, knownSpecifiers()),
    "declare namespace Doc {",
    "// ---cut---",
    code,
    "// ---cut-after---",
    "}",
  ].join("\n");

/** Marks that ask for something to be shown, which a file that is not shown cannot answer. */
const SHOWN_ONLY = /^\s*\/\/\s*(?:\^[?|^]|---cut).*\n?/gm;

/** The file, after the others of its page. */
const fileAmong = (files: ReadonlyMap<string, string>, title: string, code: string): string =>
  [
    ...[...files]
      .filter(([other]) => other !== title)
      .map(([other, text]) => `// @filename: ${other}\n${text.replaceAll(SHOWN_ONLY, "")}`),
    `// @filename: ${title}`,
    "// ---cut---",
    code,
  ].join("\n");

/** Has to run after `remarkFold`, which counts the lines that a reader sees. */
export const remarkTwoslash = () => (tree: Root) => {
  const blocks = codeBlocks(tree).filter(({ lang, meta }) =>
    isTwoslash({ language: lang ?? "", meta: meta ?? "" }),
  );
  const titled = blocks.flatMap((node) => {
    const title = titleOf({ meta: node.meta ?? "" });
    return title === undefined ? [] : [{ node, title }];
  });
  const files = new Map(titled.map(({ node, title }) => [title, node.value]));
  for (const node of blocks)
    if (isSignature({ meta: node.meta ?? "" })) node.value = signatureFile(node.value);
  if (files.size > 1)
    for (const { node, title } of titled) node.value = fileAmong(files, title, node.value);
};

/** Changes with anything that the types in a popup can come from. */
function fingerprint(): string {
  const hash = createHash("sha256");
  const sources = ["packages/*/package.json", "packages/*/src/**/*.{ts,tsx}", "registry/*.tsx"];
  for (const path of [
    "pnpm-lock.yaml",
    "tsconfig.base.json",
    "scripts/docs/blocks.ts",
    "scripts/docs/examples.ts",
    "apps/web/src/lib/twoslash.ts",
    ...globSync(sources, { cwd: repo }).toSorted(),
  ])
    hash.update(path).update(readFileSync(join(repo, path)));
  return hash.digest("hex");
}

/**
 * Keeps each result in a file. Fumadocs has such a cache too, but its key is only the example, so an
 * edit to a package would leave old types in it, and it writes in place, so another server can read
 * half a result. Use `fumadocs-twoslash/cache-fs` again once it takes a version and writes atomically.
 */
function typesCache(): TwoslashTypesCache {
  const version = fingerprint();
  const fileOf = (code: string, lang = "ts"): string =>
    join(
      cacheDir,
      `${createHash("sha256").update(`${version}\n${lang}\n${code}`).digest("hex")}.json`,
    );
  return {
    init: () => void mkdirSync(cacheDir, { recursive: true }),
    read(code, lang) {
      const file = fileOf(code, lang);
      return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
    },
    write(code, data, lang) {
      const file = fileOf(code, lang);
      const draft = `${file}.${randomUUID()}`;
      writeFileSync(draft, JSON.stringify(data));
      renameSync(draft, file);
    },
  };
}

function readBaseOptions(): Record<string, unknown> {
  const text = readFileSync(join(repo, "tsconfig.base.json"), "utf8");
  const config: { compilerOptions: Record<string, unknown> } = JSON.parse(text);
  return config.compilerOptions;
}

export const twoslashTransformers = (): Transformer[] => [
  transformerTwoslash({
    explicitTrigger: false,
    throws: true,
    typesCache: typesCache(),
    twoslashOptions: {
      cwd: web,
      compilerOptions: { ...readBaseOptions(), ...exampleOptions(repo) },
      extraFiles: { "ambient.d.ts": AMBIENT },
      // Twoslash says `any` for `<button>` and other names that the compiler does know the type of.
      // Delete this once `fumadocs-twoslash` shows the type of a JSX element's name.
      filterNode: (node) => node.type !== "hover" || !/: any(?:\nimport .*)?$/.test(node.text),
    },
  }),
  {
    name: "cropskit:signature",
    // The line break before the closing brace, which was cut off, would be an empty last line.
    preprocess(code) {
      return isSignature({ meta: metaOf(this.options) }) ? code.trimEnd() : undefined;
    },
  },
];

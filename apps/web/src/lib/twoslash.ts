/**
 * Types on hover, in every TypeScript block. A block compiles as it does in `scripts/docs/examples.ts`:
 * a file of its page can import the others, and a signature knows the names that it uses. What that
 * takes is put in front of the code here, and Twoslash cuts it off again. Markdown never has it,
 * because Fumadocs writes that from the source of the page.
 */
import { createHash } from "node:crypto";
import { globSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { transformerTwoslash, type TwoslashTypesCache } from "fumadocs-twoslash";
import { createFileSystemTypesCache } from "fumadocs-twoslash/cache-fs";
import type { Code, Root } from "mdast";
import {
  AMBIENT,
  exampleOptions,
  isSignature,
  signatureImports,
  titleOf,
} from "../../../../scripts/docs/examples";
import { publicExports, specifiersOf } from "../../../../scripts/docs/exports";
import { codeBlocks, metaOf, type Transformer } from "./code-blocks";

const web = resolve(import.meta.dirname, "../..");
const repo = resolve(web, "../..");
const CACHE = "node_modules/.cache/twoslash";

const isChecked = ({ lang, meta }: Code): boolean =>
  /^tsx?$/.test(lang ?? "") && !/\bno-?twoslash\b/.test(meta ?? "");

let specifiers: Map<string, string> | undefined;
function knownSpecifiers(): Map<string, string> {
  if (specifiers) return specifiers;
  const workDir = join(web, CACHE);
  mkdirSync(workDir, { recursive: true });
  specifiers = specifiersOf(publicExports(repo, workDir));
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
  const blocks = codeBlocks(tree).filter(isChecked);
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
    "scripts/docs/examples.ts",
    "apps/web/src/lib/twoslash.ts",
    ...globSync(sources, { cwd: repo }).toSorted(),
  ])
    hash.update(path).update(readFileSync(join(repo, path)));
  return hash.digest("hex");
}

/** Fumadocs' cache only looks at the example, so an edit to a package would leave old types in it. */
function typesCache(): TwoslashTypesCache {
  const cache = createFileSystemTypesCache({ cwd: web, dir: CACHE });
  const version = fingerprint();
  const key = (code: string, lang = "ts"): string => `${version}\n${lang}\n${code}`;
  return {
    init: () => cache.init?.(),
    read: (code, lang) => cache.read(key(code, lang)),
    write: (code, data, lang) => cache.write(key(code, lang), data),
  };
}

const readBaseOptions = (): Record<string, unknown> =>
  JSON.parse(readFileSync(join(repo, "tsconfig.base.json"), "utf8")).compilerOptions;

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

/**
 * What the fence of a code block says about it. The site imports this in the browser too, so nothing
 * from Node belongs here.
 */
import type { CodeBlock } from "./site.ts";

export const isExample = ({ language }: Pick<CodeBlock, "language">): boolean =>
  /^tsx?$/.test(language);
export const isSignature = ({ meta }: Pick<CodeBlock, "meta">): boolean =>
  /\bsignature\b/.test(meta);
export const titleOf = ({ meta }: Pick<CodeBlock, "meta">): string | undefined =>
  /\btitle="([^"]+)"/.exec(meta)?.[1];

import { rehypeCodeDefaultOptions } from "fumadocs-core/mdx-plugins";
import { defineConfig } from "fumadocs-mdx/config";
import { foldTransformer, remarkFold } from "./src/lib/fold";
import { remarkTwoslash, twoslashTransformers } from "./src/lib/twoslash";

export default defineConfig({
  mdxOptions: {
    remarkPlugins: (plugins) => [remarkFold, ...plugins, remarkTwoslash],
    rehypeCodeOptions: {
      transformers: [
        ...(rehypeCodeDefaultOptions.transformers ?? []),
        ...twoslashTransformers(),
        foldTransformer,
      ],
    },
  },
});

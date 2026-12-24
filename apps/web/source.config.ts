import { rehypeCodeDefaultOptions } from "fumadocs-core/mdx-plugins";
import { defineConfig } from "fumadocs-mdx/config";
import { foldTransformer, remarkFold } from "./src/lib/fold";

export default defineConfig({
  mdxOptions: {
    remarkPlugins: (plugins) => [remarkFold, ...plugins],
    rehypeCodeOptions: {
      transformers: [...(rehypeCodeDefaultOptions.transformers ?? []), foldTransformer],
    },
  },
});

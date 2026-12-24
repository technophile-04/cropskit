import { Tab, Tabs } from "fumadocs-ui/components/tabs";
import defaultMdxComponents from "fumadocs-ui/mdx";
import type { MDXComponents } from "mdx/types";
import { Aside } from "./aside";
import { Benchmarks } from "./benchmarks";
import { Code } from "./code";

export const mdxComponents = {
  ...defaultMdxComponents,
  Aside,
  Benchmarks,
  pre: Code,
  Tab,
  Tabs,
} satisfies MDXComponents;

declare global {
  type MDXProvidedComponents = typeof mdxComponents;
}

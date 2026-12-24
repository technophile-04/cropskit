import { Accordion, Accordions } from "fumadocs-ui/components/accordion";
import { Tab, Tabs } from "fumadocs-ui/components/tabs";
import defaultMdxComponents from "fumadocs-ui/mdx";
import type { MDXComponents } from "mdx/types";
import type { ReactNode } from "react";
import { Benchmarks } from "./benchmarks";
import { Code } from "./code";

/** Depth that a first-time reader can skip. Closed by default. */
function Aside({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Accordions>
      <Accordion title={title}>{children}</Accordion>
    </Accordions>
  );
}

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

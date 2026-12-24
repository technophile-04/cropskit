import { CodeBlock, Pre } from "fumadocs-ui/components/codeblock";
import { type ComponentProps, useState } from "react";

type Props = ComponentProps<"pre"> & { "data-folds"?: string };

/** A code block, with a button for the lines that it folds away. */
export function Code({ "data-folds": folds, children, ...props }: Props) {
  const [isOpen, setOpen] = useState(false);
  const block = (
    <CodeBlock {...props}>
      <Pre>{children}</Pre>
    </CodeBlock>
  );
  if (folds === undefined) return block;
  return (
    <div data-folded={isOpen ? "false" : "true"} className="my-4 [&>figure]:my-0">
      {block}
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setOpen(!isOpen)}
        className="mt-1.5 text-xs text-fd-muted-foreground hover:text-fd-foreground"
      >
        {isOpen ? "Show fewer lines" : "Show all lines"}
      </button>
    </div>
  );
}

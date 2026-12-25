import { CodeBlock, Pre } from "fumadocs-ui/components/codeblock";
import { type ComponentProps, useState } from "react";

/** What the button says for each kind of fold, while it is closed and while it is open. */
const LABELS = {
  lines: ["Show all lines", "Show fewer lines"],
  type: ["Show full type", "Hide full type"],
} as const;

type Props = ComponentProps<"pre"> & { "data-folds"?: keyof typeof LABELS };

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
        {LABELS[folds][isOpen ? 1 : 0]}
      </button>
    </div>
  );
}

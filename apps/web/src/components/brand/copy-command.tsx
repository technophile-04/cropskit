import type { ReactNode } from "react";
import { useCopy } from "@/lib/use-copy";
import { Glyph } from "./glyph";

/** A shell command that copies itself. */
export function CopyCommand({ command }: { command: string }): ReactNode {
  const { outcome, copy } = useCopy();
  return (
    <button
      type="button"
      onClick={() => void copy(command)}
      className="group flex min-h-12 min-w-0 items-center gap-3 border px-4 text-start font-mono text-[0.8125rem] transition-colors hover:border-fd-foreground"
    >
      <span className="sr-only">Copy </span>
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{command}</span>
      <Glyph
        name={outcome === "copied" ? "check" : "copy"}
        className={`size-4 ${outcome === "copied" ? "text-fd-primary" : "text-fd-muted-foreground group-hover:text-fd-foreground"}`}
      />
      <span role="status" className="sr-only">
        {outcome === "copied" && "Copied"}
        {outcome === "failed" && "Your browser did not allow copying"}
      </span>
    </button>
  );
}

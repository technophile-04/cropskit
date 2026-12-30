import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { CopyCommand } from "@/components/brand/copy-command";
import { addUiCommand } from "@/lib/shared";

const COMMANDS = {
  pnpm: "pnpm add @cropskit/react @cropskit/ui",
  shadcn: addUiCommand,
  npm: "npm install @cropskit/react @cropskit/ui",
} as const;
type Tool = keyof typeof COMMANDS;
const TOOLS: readonly Tool[] = ["pnpm", "shadcn", "npm"];

export function Install(): ReactNode {
  const [tool, setTool] = useState<Tool>("pnpm");
  return (
    <section
      className="seam grid items-center gap-10 px-4 py-20 sm:px-8 lg:grid-cols-2"
      aria-labelledby="install"
    >
      <h2
        id="install"
        className="max-w-[14ch] text-4xl font-semibold tracking-[-0.035em] text-balance sm:text-5xl"
      >
        Install cropskit.
      </h2>
      <div className="min-w-0">
        <div className="flex gap-6" role="group" aria-label="Install with">
          {TOOLS.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === tool}
              onClick={() => setTool(id)}
              className="min-h-11 border-b-2 border-transparent font-mono text-sm text-fd-muted-foreground transition-colors hover:text-fd-foreground aria-pressed:border-fd-foreground aria-pressed:text-fd-foreground"
            >
              {id}
            </button>
          ))}
        </div>
        <div className="mt-4 grid">
          {/* A new one for each command, so that "Copied" does not outlive its text. */}
          <CopyCommand key={tool} command={COMMANDS[tool]} />
        </div>
        <Link
          to="/docs/$"
          params={{ _splat: "" }}
          className="mt-4 inline-flex min-h-11 items-center font-medium underline decoration-fd-border underline-offset-[6px] hover:decoration-fd-foreground"
        >
          Read the docs →
        </Link>
      </div>
    </section>
  );
}

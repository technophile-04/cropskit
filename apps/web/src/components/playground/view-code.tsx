import { lazy, type ReactNode, Suspense, useId, useState } from "react";
import type { Scheme } from "@/lib/sandbox/themes";
import type { Look } from "./themes";

const CodePanel = lazy(() => import("./code-panel"));

type ViewCodeProps = { look: Look; scheme: Scheme };

/** The code behind the look on the stage. It loads when someone wants to see it. */
export function ViewCode({ look, scheme }: ViewCodeProps): ReactNode {
  const [isOpen, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="pg-code">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={id}
        onClick={() => setOpen(!isOpen)}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="m8 4 8 8-8 8" />
        </svg>
        View code
      </button>
      <div id={id} hidden={!isOpen}>
        {isOpen && (
          <Suspense>
            <CodePanel look={look} scheme={scheme} />
          </Suspense>
        )}
      </div>
    </div>
  );
}

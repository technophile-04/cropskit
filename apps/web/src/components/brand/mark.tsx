import type { ReactNode } from "react";

/** Two leaves over two layers: a crop, and a stack that gets narrower. */
export function Mark({ className = "h-4 w-auto" }: { className?: string }): ReactNode {
  return (
    <svg viewBox="0 0 26 20" aria-hidden="true" className={className} fill="currentColor">
      <path d="M0 0h12l2 4H2zm14 0h12l-2 4h-8zM4 8h18l-2 4H6zm4 8h10l-2 4h-6z" />
    </svg>
  );
}

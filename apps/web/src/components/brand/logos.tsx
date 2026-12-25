import type { ReactNode } from "react";
import { type LogoId, LOGOS } from "./logo-paths";

/** A mark and its name. The mark sits in a square, so that a row of them lines up. */
export function Logo({ id }: { id: LogoId }): ReactNode {
  const { name, viewBox, path } = LOGOS[id];
  return (
    <>
      <svg viewBox={viewBox} aria-hidden="true" className="size-5 flex-none" fill="currentColor">
        <path d={path} />
      </svg>
      {name}
    </>
  );
}

import type { ReactNode } from "react";

/** Hairline glyphs on a 24-unit grid, in the color of the text around them. */
const GLYPHS = {
  arrow: "M4 12h16m-6-6 6 6-6 6",
  batch: "M4 4h10v10H4zM10 14v6h10V10h-6",
  chains: "M9 8H4v8h5m6-8h5v8h-5M8 12h8",
  check: "m4 12 5 5L20 6",
  copy: "M8 8h12v12H8zM4 16V4h12",
  cross: "M5 5l14 14M19 5 5 19",
  license: "M12 3v18M5 7h14M5 7l-3 7h6zm14 0-3 7h6zM8 21h8",
  play: "M7 4v16l13-8z",
  signature: "M3 20h18M4 15c4 0 7-11 9-11s-2 11 0 11 2-4 4-4 1 4 4 4",
  standards: "M12 3 4 7v5c0 5 3 8 8 9 5-1 8-4 8-9V7zM9 12l2 2 4-4",
  types: "M4 4h16v16H4zM8 10h5m-2.5 0v7M17 11c-3-2-4 2-1.5 2.5S17 17.5 14 16.5",
} as const;

export function Glyph({
  name,
  className = "size-5",
}: {
  name: keyof typeof GLYPHS;
  className?: string;
}): ReactNode {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`flex-none ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="square"
    >
      <path d={GLYPHS[name]} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

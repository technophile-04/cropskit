import type { ReactNode } from "react";

/** Hairline glyphs on a 24-unit grid, in the color of the text around them. */
const GLYPHS = {
  arrow: "M4 12h16m-6-6 6 6-6 6",
  batch: "M4 4h10v10H4zM10 14v6h10V10h-6",
  chains: "M9 8H4v8h5m6-8h5v8h-5M8 12h8",
  check: "m4 12 5 5L20 6",
  copy: "M8 8h12v12H8zM4 16V4h12",
  cross: "M5 5l14 14M19 5 5 19",
  gas: "M3 21h12M5 21V4h9v17M5 11h9m0 3h2v3a2 2 0 0 0 4 0V9l-3-3m3 6h-2V8",
  pause: "M8 5v14M16 5v14",
  play: "M7 4v16l13-8z",
  signature: "M3 20h18M4 15c4 0 7-11 9-11s-2 11 0 11 2-4 4-4 1 4 4 4",
  standards: "M12 3 4 7v5c0 5 3 8 8 9 5-1 8-4 8-9V7zM9 12l2 2 4-4",
  wallet: "M17 7V3H5a2 2 0 0 0 0 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5m14 9v.01",
  delegation: "M11 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM2 20v-2a5 5 0 0 1 10 0v2m1-10h9m-4-4 4 4-4 4",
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

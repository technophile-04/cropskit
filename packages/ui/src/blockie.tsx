import { type ReactNode, useMemo } from "react";

const SIZE = 8;

/** Draws the numbers that every blockies implementation draws, so that all of them agree. */
function randomFrom(seed: string): () => number {
  const state: [number, number, number, number] = [0, 0, 0, 0];
  for (let i = 0; i < seed.length; i += 1) {
    const slot = i % 4;
    const value = state[slot] ?? 0;
    state[slot] = (value << 5) - value + seed.charCodeAt(i);
  }
  return () => {
    const [first, , , last] = state;
    const mixed = first ^ (first << 11);
    state.shift();
    state.push(last ^ (last >> 19) ^ mixed ^ (mixed >> 8));
    return (state[3] >>> 0) / 2 ** 31;
  };
}

function draw(address: string) {
  const random = randomFrom(address.toLowerCase());
  const color = (): string => {
    const hue = Math.floor(random() * 360);
    const saturation = random() * 60 + 40;
    const lightness = (random() + random() + random() + random()) * 25;
    return `hsl(${hue} ${saturation}% ${lightness}%)`;
  };
  const [main, background, spots] = [color(), color(), color()];
  const paths = { main: "", spots: "" };
  for (let y = 0; y < SIZE; y += 1)
    for (let x = 0; x < SIZE / 2; x += 1) {
      const kind = Math.floor(random() * 2.3);
      if (kind === 0) continue;
      // The right half mirrors the left one.
      const cells = `M${x} ${y}h1v1h-1zM${SIZE - 1 - x} ${y}h1v1h-1z`;
      paths[kind === 1 ? "main" : "spots"] += cells;
    }
  return { main, background, spots, paths };
}

/** The picture that wallets and block explorers show for an address. Made here, not fetched. */
export function Blockie({ address }: { address: string }): ReactNode {
  const { main, background, spots, paths } = useMemo(() => draw(address), [address]);
  return (
    <svg viewBox="0 0 8 8" shapeRendering="crispEdges" aria-hidden="true">
      <path fill={background} d="M0 0h8v8H0z" />
      <path fill={main} d={paths.main} />
      <path fill={spots} d={paths.spots} />
    </svg>
  );
}

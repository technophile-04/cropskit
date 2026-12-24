import { useState, type ReactNode } from "react";
import { Figure } from "./Figure";

// Static high-correction QR for "cropskit pairing demo". A scan must never initiate a real connection.
const matrix = [
  "11111110000110000101101111111",
  "10000010001011000011001000001",
  "10111010100000001001001011101",
  "10111010111000100100101011101",
  "10111010010010110011001011101",
  "10000010011010111000001000001",
  "11111110101010101010101111111",
  "00000000001001010111100000000",
  "00011011011011010001000001100",
  "10001100001001100010000110010",
  "01011011010111111101111111100",
  "11011000000010111001110011010",
  "10101111011011111110001101011",
  "00111001110100000010001111101",
  "10001010101010010001001101101",
  "01111000110111010010111011100",
  "00011010110100000010100100010",
  "10000100000000101100000011100",
  "11111011111010000011010111001",
  "11011000110011001010010010110",
  "11010010001001010000111111101",
  "00000000111010111100100011010",
  "11111110100011010111101011000",
  "10000010001000100110100011011",
  "10111010111100100001111110010",
  "10111010111110100001110100110",
  "10111010010110111110000110111",
  "10000010001000000110010010101",
  "11111110011010011101100110000",
];

function dots(ready: boolean): string {
  return matrix
    .flatMap((row, y) =>
      Array.from(row, (bit, x) => {
        const eye = (x < 7 && (y < 7 || y >= 22)) || (x >= 22 && y < 7);
        const mark = Math.abs(x - 14) <= 3 && Math.abs(y - 14) <= 3;
        return eye || mark || (ready && bit === "0") ? "" : `M${x} ${y}h.01`;
      }),
    )
    .join("");
}

const code = dots(true);
const skeleton = dots(false);

function Matrix({ ready }: { ready: boolean }): ReactNode {
  return (
    <g transform="translate(193 58) scale(5)">
      <path
        d={ready ? code : skeleton}
        className={ready ? undefined : "ck-glow"}
        stroke={ready ? "#101020" : "#888eaf"}
        strokeWidth={ready ? ".96" : ".6"}
        strokeLinecap="round"
      />
      {["0 0", "22 0", "0 22"].map((position) => (
        <g
          key={position}
          transform={`translate(${position})`}
          color={ready ? "#101020" : "#b6b8d0"}
        >
          <rect width="6" height="6" rx="1.5" stroke="currentColor" />
          <rect x="1.5" y="1.5" width="3" height="3" rx=".7" fill="currentColor" />
        </g>
      ))}
      <rect
        x="11.1"
        y="11.1"
        width="5.8"
        height="5.8"
        rx="1.4"
        fill={ready ? "#635bff" : "#a2a7c2"}
      />
      <path
        d="M15.7 13H12.4V15.3H15.7ZM12.4 13 15 12.4V13M15.7 14.2H14.6"
        stroke="white"
        strokeWidth=".4"
        strokeLinejoin="round"
      />
    </g>
  );
}

export function QrCraftIllustration(): ReactNode {
  const [ready, setReady] = useState(false);
  return (
    <Figure
      label={
        ready
          ? "Demo QR fills the reserved frame without layout shift. Scanning returns static demo text."
          : "Hover warms the relay. Placeholder dots reserve the exact QR dimensions."
      }
      controls={
        <button type="button" onClick={() => setReady((value) => !value)}>
          {ready ? "Show placeholder" : "Reveal demo QR"}
        </button>
      }
    >
      <path d="M80 128H171" stroke="var(--ck-rule)" />
      <path d="M80 128H171" className="ck-flow" pathLength="100" stroke="var(--ck-violet)" />
      <path d="m150 123 5 5-5 5" stroke="var(--ck-violet)" />
      <g transform="translate(77 128)" stroke="var(--ck-violet)">
        <path d="M-45 0 0-25 45 0 0 25Z" fill="var(--ck-tint)" />
        <path d="M-45 0V9L0 34 45 9V0L0 25Z" fill="var(--ck-wash)" />
        <path
          d="M-12-16 16-4 5-1 12 10 7 13 0 2-5 13Z"
          fill="var(--ck-paper)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </g>
      <text x="77" y="80" className="ck-caption" textAnchor="middle">
        ON HOVER
      </text>
      <text x="77" y="188" textAnchor="middle" color="var(--ck-green)">
        Relay warm
      </text>
      <rect
        x="170.5"
        y="35.5"
        width="185"
        height="185"
        fill="white"
        stroke="var(--ck-line)"
        rx="10"
      />
      <path
        stroke="var(--ck-violet)"
        strokeWidth="1.5"
        d="M163 48V28H183M343 28H363V48M163 208V228H183M343 228H363V208"
      />
      <Matrix ready={ready} />
    </Figure>
  );
}

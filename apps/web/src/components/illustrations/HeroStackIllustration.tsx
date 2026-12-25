import { useId, useState, type ReactNode } from "react";
import { Mark } from "@/components/brand/mark";
import "./illustrations.css";

const modules = [
  {
    label: "Discovery",
    x: 280,
    y: 120,
    angle: 90,
    rise: 0,
    glyph: "M0 0h3v1H1v2H0zM5 0h3v3H7V1H5zM0 5h1v2h2v1H0zM7 5h1v3H5V7h2zM2 2h4v4H2zM3 3h2v2H3z",
  },
  {
    label: "Pairing",
    x: 178,
    y: 168,
    angle: 0,
    rise: 23,
    glyph: "M3 0h5v4H5v4H0V3h3zM5 1h2v2H5zM1 4h2v3H1z",
  },
  {
    label: "Sessions",
    x: 382,
    y: 168,
    angle: 180,
    rise: -23,
    glyph: "M0 0h6v2h2v6H2V6H0zM1 1v4h1V2h3V1zM3 3h2v2H3zM6 3v3H3v1h4V3z",
  },
  {
    label: "Dev Wallet",
    x: 178,
    y: 276,
    angle: 0,
    rise: -23,
    glyph: "M4 0h2v2h2v1H2v4h2V4h4v4H0V2h2V1h2zM5 5h2v1H5z",
  },
  {
    label: "SIWE",
    x: 382,
    y: 276,
    angle: 180,
    rise: 23,
    glyph: "M0 0h5v5h3v1H5v1h2v1H3V4H0zM2 1h1v2H2z",
  },
  {
    label: "Ownable UI",
    x: 280,
    y: 324,
    angle: 270,
    rise: 0,
    glyph: "M0 0h8v2H0zM0 3h2v5H0zM3 3h5v5H3z",
  },
] as const;

type Module = (typeof modules)[number];
const defaults: readonly Module["label"][] = ["Discovery", "Sessions", "Dev Wallet"];
const pins = [-14, 0, 14];

function Board(): ReactNode {
  const grid = useId();
  return (
    <g aria-hidden="true">
      <defs>
        <pattern id={grid} width="16" height="16" patternUnits="userSpaceOnUse" x="7" y="13">
          <rect width="1.6" height="1.6" fill="var(--color-fd-border)" />
        </pattern>
      </defs>
      <rect x="8" y="14" width="544" height="416" fill={`url(#${grid})`} />
      <path
        stroke="var(--ck-edge)"
        d="M3 14h10M8 9v10M547 14h10M552 9v10M3 430h10M8 425v10M547 430h10M552 425v10"
      />
      <g stroke="var(--color-fd-border)">
        {[62, 94, 126, 158, 190, 254, 286, 318, 350, 382].map((y) => (
          <path key={y} d={`M8 ${y}h4M552 ${y}h-4`} />
        ))}
        <path d="M178 48V396M382 48V396M58 120H502M58 324H502" strokeDasharray="4 5" />
      </g>
      <path
        stroke="var(--color-fd-muted-foreground)"
        d="M172 120h12M178 114v12M376 120h12M382 114v12M172 324h12M178 318v12M376 324h12M382 318v12"
      />
      <path
        stroke="var(--ck-hair)"
        d="M8 222h9M552 222h-9M175 48h6M178 45v6M379 48h6M382 45v6M175 396h6M178 393v6M379 396h6M382 393v6"
      />
      <rect
        x="178"
        y="120"
        width="204"
        height="204"
        rx="0"
        fill="var(--color-fd-muted)"
        stroke="var(--ck-edge)"
      />
      <g stroke="var(--ck-hair)">
        <path d="M186 128h4v4h-4zM370 128h4v4h-4zM186 312h4v4h-4zM370 312h4v4h-4z" />
        <path d="M207 138h8M211 134v8M345 138h8M349 134v8M207 306h8M211 302v8M345 306h8M349 302v8" />
        <rect x="217" y="170" width="126" height="104" />
      </g>
      <path
        fill="var(--ck-hair)"
        d="M189 215h4v2h-4zM189 221h4v2h-4zM189 227h4v2h-4zM367 215h4v2h-4zM367 221h4v2h-4zM367 227h4v2h-4z"
      />
      <rect x="221" y="174" width="118" height="96" rx="0" fill="currentColor" />
      <g color="var(--color-fd-background)">
        <svg x="260.5" y="194" width="39" height="30">
          <Mark className="ck-matrix-mark" />
        </svg>
        <text x="280" y="249" className="ck-matrix-word">
          cropskit
        </text>
      </g>
    </g>
  );
}

function Socket({ rise }: { rise: number }): ReactNode {
  const depth = rise ? 43 : 54;
  return (
    <g>
      <rect
        y="-25"
        width="17"
        height="50"
        fill="var(--color-fd-secondary)"
        stroke="var(--ck-edge)"
      />
      {pins.map((pin) => {
        const end = rise ? rise + pin * 0.65 : pin;
        const elbow = 29 - Math.sign(rise) * pin * 0.42;
        const trace = `M13 ${pin}H${elbow}V${end}H${depth}`;
        return (
          <g key={pin}>
            <rect
              y={pin - 4}
              width="13"
              height="8"
              fill="var(--color-fd-background)"
              stroke="var(--ck-edge)"
            />
            <path d={trace} stroke="var(--ck-hair)" />
            <rect x={depth - 4} y={end - 2} width="4" height="4" fill="var(--ck-hair)" />
            <g className="ck-signal">
              <path d={trace} stroke="currentColor" pathLength="1" />
              <rect x={depth - 4} y={end - 2} width="4" height="4" fill="currentColor" />
            </g>
          </g>
        );
      })}
    </g>
  );
}

function Plug({
  module,
  connected,
  preview,
  onPreview,
  onToggle,
}: {
  module: Module;
  connected: boolean;
  preview: boolean;
  onPreview: (active: boolean) => void;
  onToggle: () => void;
}): ReactNode {
  const { label, x, y, angle, rise, glyph } = module;
  // Draw each socket facing right, then turn the label upright again.
  const vertical = angle === 90 || angle === 270;
  const width = vertical ? 142 : 126;
  const length = vertical ? 76 : width;
  const gap = vertical ? 32 : 34;
  const span = vertical ? width : 76;
  return (
    <g
      className="ck-module"
      transform={`translate(${x} ${y}) rotate(${angle})`}
      role="button"
      tabIndex={0}
      aria-label={label}
      aria-pressed={connected}
      data-seated={connected || preview}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse" && !connected) onPreview(true);
      }}
      onPointerLeave={() => onPreview(false)}
      onClick={onToggle}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          if (!event.repeat) onToggle();
        }
      }}
    >
      <Socket rise={rise} />
      <g className="ck-carriage" transform={`translate(-${gap} 0)`}>
        {pins.map((pin) => (
          <g key={pin}>
            <rect
              x="-1"
              y={pin - 3}
              width="13"
              height="6"
              fill="var(--color-fd-card)"
              stroke="var(--ck-edge)"
            />
            <rect x="7" y={pin - 2} width="4" height="4" fill="var(--color-fd-muted-foreground)" />
            <rect className="ck-signal" y={pin - 3} width="12" height="6" fill="currentColor" />
          </g>
        ))}
        <g transform={`translate(${-length / 2} 0) rotate(${-angle})`}>
          <rect
            className="ck-face"
            x={-width / 2}
            y="-38"
            width={width}
            height="76"
            rx="0"
            fill="var(--color-fd-card)"
            stroke="var(--ck-edge)"
          />
          <path d={`M${1 - width / 2} 34H${width / 2 - 1}`} stroke="var(--color-fd-border)" />
          <rect x={8 - width / 2} y="-30" width="3" height="3" fill="var(--ck-hair)" />
          <rect x={width / 2 - 10} y="-30" width="3" height="3" fill="var(--ck-hair)" />
          <path
            d={glyph}
            transform="translate(-12 -24) scale(3)"
            fill="currentColor"
            fillRule="evenodd"
          />
          <text y="23">{label}</text>
          <rect
            className="ck-focus"
            x={3 - width / 2}
            y="-35"
            width={width - 6}
            height="70"
            stroke="currentColor"
            strokeDasharray="3 3"
          />
        </g>
      </g>
      <rect x={-length - gap} y={-span / 2} width={length + gap} height={span} fill="transparent" />
    </g>
  );
}

export function HeroStackIllustration(): ReactNode {
  const [connected, setConnected] = useState(defaults);
  const [preview, setPreview] = useState<Module["label"]>();
  return (
    <div className="ck-matrix">
      <svg
        viewBox="0 0 560 444"
        fill="none"
        role="group"
        aria-label="Socket matrix. Select a module to connect or disconnect it."
      >
        <Board />
        {modules.map((module) => (
          <Plug
            key={module.label}
            module={module}
            connected={connected.includes(module.label)}
            preview={preview === module.label}
            onPreview={(active) => setPreview(active ? module.label : undefined)}
            onToggle={() => {
              setPreview(undefined);
              setConnected((current) =>
                current.includes(module.label)
                  ? current.filter((label) => label !== module.label)
                  : [...current, module.label],
              );
            }}
          />
        ))}
      </svg>
      <div className="ck-matrix-controls">
        <output>
          {connected.length} / {modules.length} connected
        </output>
        <span>Select a module</span>
        <button
          type="button"
          onClick={() => {
            setConnected(defaults);
            setPreview(undefined);
          }}
        >
          Reset
        </button>
      </div>
    </div>
  );
}

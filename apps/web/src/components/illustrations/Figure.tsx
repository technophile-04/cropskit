import { useId, type ReactNode } from "react";
import "./illustrations.css";

type FigureProps = {
  label: string;
  children: ReactNode;
  controls?: ReactNode;
  hero?: boolean;
};

export function Figure({ label, children, controls, hero = false }: FigureProps): ReactNode {
  const grid = useId();
  return (
    <div className="ck-figure">
      <svg
        className="w-full h-auto"
        role="img"
        aria-label={label}
        viewBox={hero ? "0 0 560 444" : "0 0 400 256"}
        fill="none"
      >
        <defs>
          <pattern id={grid} width="16" height="16" patternUnits="userSpaceOnUse" x="7" y="7">
            <circle cx="1" cy="1" r=".85" fill="var(--ck-line)" />
          </pattern>
        </defs>
        {!hero && (
          <>
            <rect x="8" y="8" width="384" height="240" fill={`url(#${grid})`} opacity=".6" />
            <path
              stroke="var(--ck-rule)"
              d="M3 8h10M8 3v10M387 8h10M392 3v10M3 248h10M8 243v10M387 248h10M392 243v10"
            />
          </>
        )}
        {children}
      </svg>
      {controls && <div className="ck-controls">{controls}</div>}
    </div>
  );
}

export function Ether(): ReactNode {
  return (
    <g fill="currentColor">
      <path d="M0-50 30 0 0-13Z" />
      <path d="M0-50-30 0 0-13Z" opacity=".68" />
      <path d="M0-13 30 0 0 17Z" opacity=".8" />
      <path d="M0-13-30 0 0 17Z" opacity=".48" />
      <path d="M0 23 30 6 0 49Z" />
      <path d="M0 23-30 6 0 49Z" opacity=".6" />
    </g>
  );
}

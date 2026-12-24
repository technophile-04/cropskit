import { useId, type ReactNode } from "react";
import { Ether, Figure } from "./Figure";

const layers = ["ui", "react", "core", "pairing", "adapters", "dev"];
const lid = "M-160-6-12-80H12L160-6V6L12 80H-12L-160 6Z";
const lip = "M-160 6-12 80H12L160 6V20L12 94H-12L-160 20Z";

function Slab({ name, index, finish }: { name: string; index: number; finish: string }): ReactNode {
  return (
    <g className="ck-slab" transform={`translate(220 ${125 + index * 39})`}>
      <path
        d="M-160 18-12 92H12L160 18V29L12 103H-12L-160 29Z"
        fill="var(--ck-violet)"
        opacity=".09"
      />
      <path d={lip} stroke="var(--ck-rule)" fill="var(--ck-wash)" />
      <path d="M12 80 160 6V20L12 94Z" fill="var(--ck-line)" opacity=".62" />
      <path d="M-12 80V94M12 80V94" stroke="var(--ck-rule)" />
      <path d={lid} fill={`url(#${finish})`} stroke="var(--ck-rule)" />
      <path d="M-145 0-9-68H9L145 0 9 68H-9Z" stroke="var(--ck-line)" />
      <path
        d="M-120 0 0 60 120 0 0-60Z"
        stroke="var(--ck-violet)"
        strokeDasharray="2 5"
        opacity=".48"
      />
      <path
        className="ck-edge"
        d="M-160 6-12 80H12L160 6"
        strokeWidth="1.6"
        stroke="var(--ck-violet)"
      />
      <path d="M-149 18l15 7.5m4 2 5 2.5" stroke="var(--ck-violet)" strokeWidth="3" />
      <path d="M-75 54v9m5-6.5v9m5-6.5v9m5-6.5v9m5-6.5v9m5-6.5v9" stroke="var(--ck-rule)" />
      <path d="M67 60l65-32.5" stroke="var(--ck-paper)" strokeWidth="3" />
      <path className="ck-flow" pathLength="100" d="M67 60l65-32.5" stroke="var(--ck-violet)" />
      <path d="M-14 85H14" stroke="var(--ck-violet)" strokeWidth="2" opacity=".6" />
      <path d="M154 16H205" stroke="var(--ck-rule)" />
      <circle cx="154" cy="16" r="3" fill="var(--ck-paper)" stroke="var(--ck-violet)" />
      <path d="M201 12l4 4-4 4" stroke="var(--ck-rule)" />
      <text x="217" y="22" className="ck-mono">
        /{name}
      </text>
    </g>
  );
}

export function HeroStackIllustration(): ReactNode {
  const id = useId();
  return (
    <Figure
      hero
      label="Ethereum above six cropskit modules. UI, React, core, pairing, adapters and dev."
    >
      <defs>
        <linearGradient id={id} x2="1" y2=".35">
          <stop stopColor="var(--ck-wash)" />
          <stop offset=".5" stopColor="var(--ck-paper)" />
          <stop offset="1" stopColor="var(--ck-tint)" />
        </linearGradient>
        <radialGradient id={id + "light"}>
          <stop stopColor="#8b82ff" stopOpacity=".68" />
          <stop offset="1" stopColor="#635bff" stopOpacity="0" />
        </radialGradient>
        <pattern
          id={id + "blueprint"}
          width="64"
          height="32"
          patternUnits="userSpaceOnUse"
          x="28"
          y="13"
        >
          <path d="M0 0 64 32M0 32 64 0" stroke="var(--ck-line)" strokeWidth=".75" />
        </pattern>
      </defs>
      <path
        d="M0 110 220 0 482 131V313L220 444 0 334Z"
        fill={`url(#${id}blueprint)`}
        opacity=".4"
      />
      <g stroke="var(--ck-rule)" strokeDasharray="3 5">
        <path d="M60 74V370M380 74V370M220 8V431M29 304 220 400 411 304M29 143 220 47 411 143" />
      </g>
      <path
        stroke="var(--ck-rule)"
        d="M52 74h16m-8-8v16M372 74h16m-8-8v16M52 370h16m-8-8v16M372 370h16m-8-8v16"
      />
      <ellipse cx="220" cy="345" rx="207" ry="97" fill={`url(#${id}light)`} opacity=".4" />
      {layers
        .map((name, index) => <Slab key={name} name={name} index={index} finish={id} />)
        .toReversed()}
      <g pointerEvents="none" transform="translate(220 125)">
        <path
          stroke="var(--ck-rule)"
          d="M-120 0H120M0-60V60M-60-30 60 30M-60 30 60-30"
          opacity=".5"
        />
        <path d="M-73 0 0 36.5 73 0 0-36.5Z" fill="var(--ck-tint)" stroke="var(--ck-violet)" />
        <path
          className="ck-flow"
          d="M-73 0 0 36.5 73 0 0-36.5Z"
          pathLength="100"
          stroke="var(--ck-violet)"
        />
        <ellipse className="ck-glow" rx="112" ry="55" fill={`url(#${id}light)`} />
        <path
          d="M-42 0 0 21 42 0 0-21Z"
          fill="var(--ck-paper)"
          stroke="var(--ck-violet)"
          opacity=".75"
        />
        <g transform="translate(0 -57) scale(1.13)" color="var(--ck-violet)">
          <ellipse rx="56" ry="60" fill={`url(#${id}light)`} opacity=".52" />
          <path fill="var(--ck-paper)" d="M0-50 30 0 0 17-30 0ZM0 23 30 6 0 49-30 6Z" />
          <Ether />
          <path
            d="M0-50 30 0 0 17-30 0ZM0 23 30 6 0 49-30 6ZM0-50V17M0 23V49M-30 0 0-13 30 0"
            stroke="var(--ck-paper)"
            strokeWidth=".7"
          />
          <path
            stroke="var(--ck-paper)"
            strokeWidth=".6"
            opacity=".6"
            d="M-26-2-3-40M-22-4-3-35M-18-6-3-30M-14-8-3-25M-10-10-3-20M-23 14-3 42M-19 16-3 38M-14 19-3 34"
          />
        </g>
      </g>
    </Figure>
  );
}

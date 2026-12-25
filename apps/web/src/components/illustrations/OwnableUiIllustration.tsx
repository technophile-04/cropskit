import { Figure } from "./Figure";

const hook = "M154 190v28h114l18-18v-13";

export function OwnableUiIllustration() {
  return (
    <Figure label="A Connect button inherits the app’s shadcn theme. Its source and a custom button both use useConnectDialog.">
      <path className="plot-back" d="M46 38h302l10 10v98H46z" />
      <path className="plot-panel" d="M40 32h302l10 10v98H40z" />
      <path stroke="var(--ck-line)" d="M40 66h312M68 66V32" />
      <path stroke="currentColor" strokeWidth="1.8" d="m47 55 13-13m-6 15 8-8" />
      <text x="80" y="55">
        shadcn/ui
      </text>
      <g fill="var(--ck-violet)">
        <rect x="266" y="42" width="15" height="15" rx="2" />
        <rect x="291" y="42" width="15" height="15" rx="2" fill="var(--ck-green)" />
        <rect x="316" y="42" width="15" height="15" rx="2" fill="var(--ck-sky)" />
        <rect
          className="plot-swatch"
          x="263"
          y="39"
          width="21"
          height="21"
          rx="4"
          stroke="currentColor"
          fill="none"
        />
      </g>
      <path d="M60 86h62m-62 12h42" stroke="var(--ck-line)" strokeWidth="5" />
      <rect
        className="plot-theme"
        x="202"
        y="78"
        width="132"
        height="38"
        rx="6"
        fill="var(--ck-violet)"
      />
      <text x="268" y="103" textAnchor="middle" color="var(--ck-paper)" fontWeight="650">
        Connect
      </text>
      <path d="M268 116v56h-30" stroke="var(--ck-violet)" strokeDasharray="3 3" />
      <g className="plot-source">
        <path className="plot-back" d="M60 122h190l10 10v64H60z" />
        <path className="plot-panel" d="M54 116h190l10 10v64H54z" />
        <path
          d="m89 129-7 6 7 6m18-12 7 6-7 6m-5-10-7 18"
          stroke="var(--ck-violet)"
          strokeWidth="2"
        />
        <text x="124" y="141" className="ck-mono">
          button.tsx
        </text>
        <path stroke="var(--ck-line)" d="M54 152h200" />
        <text x="154" y="177" textAnchor="middle" className="ck-mono">
          useConnectDialog()
        </text>
      </g>
      <path d={hook} stroke="var(--ck-violet)" />
      <path d={hook} pathLength="100" className="plot-packet plot-hook" stroke="var(--ck-violet)" />
      <g className="plot-wallet">
        <circle cx="302" cy="173" r="28" stroke="var(--ck-violet)" fill="var(--ck-tint)" />
        <path
          d="M289 166v16h24v-16h-24v-3l18-4v7m8 5h-9v6h9z"
          stroke="var(--ck-violet)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </g>
    </Figure>
  );
}

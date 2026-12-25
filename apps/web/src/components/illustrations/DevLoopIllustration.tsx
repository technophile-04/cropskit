import { Figure } from "./Figure";

const loop = "M286 204h58l17-17V63l-17-17H315";

export function DevLoopIllustration() {
  return (
    <Figure label="The local chain returns JSON. Hostile Wallet tests pass for hung, locked and rejected connections, then the run repeats.">
      <path className="plot-back" d="M39 35h272l10 10v96H39z" />
      <path className="plot-panel" d="M33 29h272l10 10v96H33z" />
      <path stroke="var(--ck-line)" d="M33 62h282" />
      <path stroke="var(--ck-violet)" strokeWidth="2" d="m49 40 7 6-7 6m12 0h9" />
      <text x="82" y="51" className="ck-mono">
        localhost
      </text>
      <g fill="var(--ck-rule)">
        <circle cx="265" cy="46" r="3" />
        <circle cx="277" cy="46" r="3" />
        <circle cx="289" cy="46" r="3" />
      </g>
      <g className="ck-mono">
        <text x="48" y="86">
          cropskit dev status --json
        </text>
        <text x="48" y="112" color="var(--ck-green)">
          {'{ "ok": true, … }'}
        </text>
        <path className="plot-caret" d="M219 99v16" stroke="var(--ck-violet)" strokeWidth="7" />
      </g>
      <path d={loop} stroke="var(--ck-rule)" />
      <path d={loop} className="plot-packet" pathLength="100" stroke="var(--ck-violet)" />
      <path d="m326 40-6 6 6 6M59 135v36l18 18h12" stroke="var(--ck-rule)" />
      <path className="plot-panel" d="M86 128h192l10 10v91H86z" />
      <text x="102" y="151" fontWeight="650">
        Hostile Wallets
      </text>
      {["Hung", "Locked", "Rejected"].map((name, i) => (
        <g key={name} transform={`translate(103 ${174 + i * 21})`}>
          <text className="ck-mono">{name}</text>
          <path d="M92-5h45" stroke="var(--ck-line)" strokeDasharray="2 4" />
          <path
            className="plot-pass"
            d="m151-5 5 5 10-12"
            pathLength="1"
            stroke="var(--ck-green)"
            strokeWidth="2.5"
          />
        </g>
      ))}
    </Figure>
  );
}

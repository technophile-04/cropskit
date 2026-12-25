import { Figure } from "./Figure";

const loop = "M101 108v22M181 182h38M299 130v-22";

export function DevLoopIllustration() {
  return (
    <Figure label="devWallet creates a temporary local account and auto-approves requests. The CLI returns JSON. Hostile Wallet tests cover hung, locked and rejected connections.">
      <path className="plot-back" d="M39 29h318l10 10v69H39z" />
      <path className="plot-panel" d="M33 23h318l10 10v69H33z" />
      <path stroke="var(--ck-violet)" strokeWidth="2" d="m49 42 7 6-7 6m12 0h9" />
      <g className="ck-mono">
        <text x="80" y="53">
          cropskit dev status --json
        </text>
        <text className="plot-result" x="49" y="81" color="var(--ck-green)">
          {'{ "ok": true, … }'}
        </text>
        <text x="344" y="81" textAnchor="end" color="var(--ck-muted)">
          Anvil
        </text>
        <path className="plot-caret" d="M223 68v16" stroke="var(--ck-violet)" strokeWidth="7" />
      </g>
      <path d={loop} stroke="var(--ck-rule)" />
      <path
        d={loop}
        className="plot-packet plot-cycle"
        pathLength="100"
        stroke="var(--ck-violet)"
      />
      <path className="plot-panel" d="M21 130h150l10 10v93H21z" />
      <text x="36" y="155" fontWeight="650">
        devWallet
      </text>
      <g>
        <g transform="translate(36 162)">
          <rect width="28" height="28" rx="6" fill="#ffda64" stroke="#e79823" />
          <path
            className="plot-flame"
            fill="#d84a09"
            d="M14 25C5 25 2 16 8 10c0 3 1 4 3 5C9 10 15 8 14 3c6 3 4 9 7 10l1-3c4 8 0 15-8 15Z"
          />
          <circle className="plot-spark" cx="14" cy="20" r="3" fill="#fff4ad" />
        </g>
        <text x="73" y="182" className="ck-mono">
          0x71…2a
        </text>
      </g>
      <path stroke="var(--ck-line)" d="M21 197h160" />
      <circle cx="41" cy="215" r="4" fill="var(--ck-green)" />
      <text x="54" y="220" color="var(--ck-green)">
        Auto-approve
      </text>
      <path className="plot-panel" d="M219 130h150l10 10v93H219z" />
      <text x="233" y="155" fontWeight="650">
        Hostile Wallets
      </text>
      {["Hung", "Locked", "Rejected"].map((name, i) => (
        <g key={name} transform={`translate(233 ${177 + i * 21})`}>
          <text className="ck-mono">{name}</text>
          <path d="M73-5h27" stroke="var(--ck-line)" strokeDasharray="2 4" />
          <path
            className="plot-pass"
            data-case={name}
            d="m111-5 5 5 10-12"
            pathLength="1"
            stroke="var(--ck-green)"
            strokeWidth="2.5"
          />
        </g>
      ))}
    </Figure>
  );
}

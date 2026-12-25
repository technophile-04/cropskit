import { Figure } from "./Figure";

export function RestoreIllustration() {
  return (
    <Figure label="An extension stalls and announces twice. Matching rdns values collapse into one Wallet. After Discovery, only the last-used Wallet gets a restore attempt by default. Each Wallet has three seconds to respond.">
      <text x="35" y="42">
        Waiting for all wallets
      </text>
      <path d="M36 63h325" stroke="var(--ck-red)" strokeDasharray="5 5" />
      <circle cx="36" cy="63" r="4" fill="var(--ck-red)" />
      <g className="plot-wait" fill="var(--ck-red)">
        <circle cx="329" cy="37" r="3" />
        <circle cx="341" cy="37" r="3" />
        <circle cx="353" cy="37" r="3" />
      </g>
      <g className="ck-mono">
        {[92, 138].map((y) => (
          <g key={y} transform={`translate(32 ${y})`}>
            <rect width="126" height="34" className="plot-panel" rx="4" />
            <text x="12" y="23">
              io.wallet
            </text>
            <path d="M102 10h12v13h-12zm3 4h6" stroke="var(--ck-rule)" strokeWidth="1.5" />
          </g>
        ))}
        <text x="185" y="102" color="var(--ck-muted)">
          rdns
        </text>
      </g>
      {["M158 109h15l23 23", "M158 155h15l23-23", "M196 132h38"].map((route, i) => (
        <g key={route} stroke="var(--ck-violet)">
          <path d={route} />
          <path
            className={i === 2 ? "plot-packet plot-merged" : "plot-packet plot-merge"}
            d={route}
            pathLength="100"
          />
        </g>
      ))}
      <g className="plot-last">
        <rect
          x="234"
          y="109"
          width="133"
          height="46"
          rx="5"
          stroke="var(--ck-violet)"
          fill="var(--ck-tint)"
        />
        <text x="249" y="138" fontWeight="600">
          Last used
        </text>
        <path d="m337 132 5 5 10-12" stroke="var(--ck-violet)" strokeWidth="2" />
      </g>
      <path d="M36 200h326" stroke="var(--ck-line)" strokeWidth="4" />
      <path
        className="plot-deadline"
        d="M36 200h326"
        stroke="var(--ck-violet)"
        strokeWidth="4"
        pathLength="1"
      />
      <path d="M36 192v16m109-16v16m108-16v16m109-16v16" stroke="var(--ck-ink)" strokeWidth="1.5" />
      <circle className="plot-tick" cx="36" cy="200" r="5" fill="var(--ck-violet)" />
      <text x="34" y="229">
        Restore
      </text>
      <text x="364" y="229" textAnchor="end" color="var(--ck-violet)">
        3 s per Wallet
      </text>
    </Figure>
  );
}

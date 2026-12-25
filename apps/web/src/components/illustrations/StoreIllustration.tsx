import { Figure } from "./Figure";

const routes = ["M81 147v13l20 20h99v13", "M200 147v46", "M319 147v13l-20 20h-99v13"];

export function StoreIllustration() {
  return (
    <Figure label="Two stores disagree about the account. Browser wallets, mobile wallets and Session Connectors all use one wagmi store.">
      <g textAnchor="middle">
        <path className="plot-panel" d="M31 30h133v53H31zM236 30h133v53H236z" />
        <text x="97" y="51">
          Header store
        </text>
        <text x="97" y="72" className="ck-mono" color="var(--ck-green)">
          0x71…2a
        </text>
        <text x="303" y="51">
          Form store
        </text>
        <text x="303" y="72" className="ck-mono" color="var(--ck-red)">
          Connect
        </text>
        <path d="M164 56h20m32 0h20" stroke="var(--ck-rule)" strokeDasharray="4 3" />
        <path
          className="plot-drift"
          d="M191 51h18m-18 10h18m-14 6 10-22"
          stroke="var(--ck-red)"
          strokeWidth="2.5"
        />
        {["Browser", "Mobile", "Auth"].map((label, i) => (
          <g key={label}>
            <rect className="plot-panel" x={31 + i * 119} y="108" width="100" height="39" rx="5" />
            <text x={81 + i * 119} y="133">
              {label}
            </text>
            <path d={routes[i]} stroke="var(--ck-violet)" />
            <path
              d={routes[i]}
              className="plot-packet plot-route"
              pathLength="100"
              stroke="var(--ck-violet)"
            />
          </g>
        ))}
        <path
          className="plot-store"
          d="M91 193h208l-10 37H101z"
          fill="var(--ck-tint)"
          stroke="var(--ck-violet)"
        />
        <text x="150" y="217" fontWeight="650">
          wagmi
        </text>
        <text x="233" y="217" className="ck-mono" color="var(--ck-violet)">
          0x71…2a
        </text>
      </g>
    </Figure>
  );
}

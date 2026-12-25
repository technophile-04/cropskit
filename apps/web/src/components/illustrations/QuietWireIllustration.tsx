import { Figure } from "./Figure";

export function QuietWireIllustration() {
  return (
    <Figure label="The network stays flat on page load. Clicking Connect starts the relay and sends the first requests.">
      <path className="plot-panel" d="M28 30h333l11 11v124H28z" />
      <path
        d="M28 70h344M28 110h344M28 150h344M85 70v95m57 0V70m57 0v95m57 0V70m57 0v95"
        stroke="var(--ck-line)"
        strokeDasharray="3 4"
      />
      <text x="45" y="55">
        Page load
      </text>
      <text x="355" y="55" textAnchor="end" color="var(--ck-green)">
        0 requests
      </text>
      <circle cx="46" cy="130" r="4" fill="var(--ck-green)" />
      <path
        className="plot-idle"
        pathLength="1"
        stroke="var(--ck-green)"
        d="M46 130h153"
        strokeWidth="2"
      />
      <path
        className="plot-traffic"
        d="M199 130h20l8-30 9 46 8-16h17l9-46 10 60 8-14h17l7-25 8 25h34"
        stroke="var(--ck-violet)"
        strokeWidth="2.5"
        pathLength="1"
      />
      <path d="M199 70v111" stroke="var(--ck-violet)" strokeDasharray="4 3" />
      <g className="plot-click">
        <rect x="131" y="181" width="136" height="44" fill="var(--ck-violet)" rx="6" />
        <text x="199" y="209" color="var(--ck-paper)" textAnchor="middle" fontWeight="650">
          Connect
        </text>
      </g>
      <path
        className="plot-pointer"
        d="M246 209l29 11-12 4 8 13-6 4-8-14-8 10z"
        fill="var(--ck-paper)"
        stroke="var(--ck-ink)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <text className="plot-relay" x="352" y="188" textAnchor="end" color="var(--ck-violet)">
        Relay
      </text>
    </Figure>
  );
}

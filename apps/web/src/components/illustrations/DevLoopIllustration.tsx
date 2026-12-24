import type { ReactNode } from "react";
import { Figure } from "./Figure";

const loop = "M80 146V150L109 179H291L320 150V146";

export function DevLoopIllustration(): ReactNode {
  return (
    <Figure label="An agent follows AGENTS.md and uses cropskit dev to control the ephemeral devWallet signer on a local Anvil or Hardhat chain.">
      <path d={loop} stroke="var(--ck-rule)" />
      <path d={loop} className="ck-flow" pathLength="100" stroke="var(--ck-violet)" />
      <path d="M320 68H80" stroke="var(--ck-rule)" />
      <path d="M320 68H80" className="ck-flow" pathLength="100" stroke="var(--ck-violet)" />
      <path d="M214 62l-6 6 6 6m-10-12-6 6 6 6m-10-12-6 6 6 6" stroke="var(--ck-violet)" />
      <g textAnchor="middle">
        <text x="80" y="17" className="ck-caption">
          LOCAL CHAIN
        </text>
        <text x="320" y="17" className="ck-caption">
          TEMPORARY KEY
        </text>
        <text className="ck-caption" x="200" y="50">
          SIGN
        </text>
        <text x="80" y="137">
          Anvil / Hardhat
        </text>
        <text className="ck-mono" x="320" y="137">
          devWallet
        </text>
      </g>
      {[86, 69, 52].map((y) => (
        <g
          key={y}
          transform={`translate(80 ${y})`}
          stroke="var(--ck-rule)"
          className={y === 52 ? "ck-block" : undefined}
        >
          <path d="M-40 0V12L0 32 40 12V0" fill="var(--ck-wash)" />
          <path d="M0 20V32L40 12V0Z" fill="var(--ck-tint)" />
          <path d="M-40 0 0-20 40 0 0 20Z" fill="var(--ck-paper)" />
          <path d="M-20 0 0-10 20 0 0 10Z" stroke="var(--ck-violet)" fill="var(--ck-tint)" />
          <path d="M-33 10l8 4" stroke="var(--ck-green)" strokeWidth="3" />
        </g>
      ))}
      <g transform="translate(320 68)">
        <path
          d="M-39-21 0-42 39-21V21L0 42-39 21Z"
          fill="var(--ck-tint)"
          stroke="var(--ck-violet)"
        />
        <path
          d="M-32-17 0-34 32-17V17L0 34-32 17Z"
          fill="var(--ck-paper)"
          stroke="var(--ck-rule)"
          strokeDasharray="3 3"
        />
        <g transform="rotate(-42)" stroke="var(--ck-violet)" strokeWidth="2.5">
          <path d="M-1-4H25V6H19V2H13V6H7V3H-1A11 11 0 1 1-1-4Z" fill="var(--ck-tint)" />
          <circle cx="-14" r="3" />
        </g>
      </g>
      <path d="M118 159H272L282 169V199H118Z" stroke="var(--ck-violet)" fill="var(--ck-paper)" />
      <path d="m134 174 6 5-6 5m10 0h8" stroke="var(--ck-violet)" strokeWidth="2" />
      <text x="164" y="184" className="ck-mono">
        cropskit dev
      </text>
      <path d="M200 199V215" stroke="var(--ck-rule)" />
      <text x="200" y="232" textAnchor="middle" className="ck-mono" color="var(--ck-muted)">
        AGENTS.md
      </text>
    </Figure>
  );
}

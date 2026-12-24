import { useState, type ReactNode } from "react";
import { Ether, Figure } from "./Figure";

export function NetworkSwitchIllustration(): ReactNode {
  const [mainnet, setMainnet] = useState(false);
  return (
    <Figure
      label={`The same 0.25 ETH transaction draft stays mounted while the network changes. Active network is ${mainnet ? "Ethereum Mainnet" : "Optimism"}.`}
      controls={
        <button type="button" onClick={() => setMainnet((value) => !value)}>
          Switch to {mainnet ? "Optimism" : "Ethereum Mainnet"}
        </button>
      }
    >
      <g stroke="var(--ck-rule)">
        <path d="M46 21V154M354 21V154M36 51H364M36 112H364" strokeDasharray="3 4" />
        <path d="M38 27H54M38 145H54M346 27H362M346 145H362M46 47v8m0 53v8m308-69v8m0 53v8" />
        <path d="M68 39H322L332 49V133H78L68 123Z" fill="var(--ck-wash)" />
        <path d="M68 31H322L332 41V125H78L68 115Z" fill="var(--ck-paper)" />
      </g>
      <path d="M68 75H332" stroke="var(--ck-line)" />
      <text x="87" y="58" className="ck-caption">
        TRANSACTION
      </text>
      <g color="var(--ck-green)">
        <path
          d="M239 52v-3a4 4 0 1 1 8 0v3m-10 0h12v9h-12z"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <text x="257" y="59">
          Draft
        </text>
      </g>
      <text x="87" y="107" fontSize="22" fontWeight="600">
        0.25 ETH
      </text>
      <text x="221" y="105" className="ck-mono" color="var(--ck-muted)">
        → 0x4e…8c2
      </text>
      <path d="M200 133V159M30 184H370M30 228H370" stroke="var(--ck-rule)" />
      <path d="M105 184V159H295V184" stroke="var(--ck-line)" />
      <path
        d="M200 133V159H295V184"
        stroke="var(--ck-violet)"
        className={mainnet ? "ck-route ck-mainnet" : "ck-route"}
      />
      <circle cx="200" cy="133" r="4" fill="var(--ck-violet)" />
      <g className={mainnet ? "ck-slider ck-mainnet" : "ck-slider"}>
        <rect
          x="22"
          y="180"
          width="166"
          height="52"
          rx="7"
          stroke="var(--ck-violet)"
          fill="var(--ck-tint)"
          strokeWidth="1.5"
        />
        <path d="M99 174h12l-6 6Z" fill="var(--ck-violet)" />
        <circle cx="105" cy="159" r="4" fill="var(--ck-violet)" />
      </g>
      <circle cx="55" cy="206" r="13" fill="#ed253e" />
      <text x="55" y="211" textAnchor="middle" color="white" fontWeight="800" fontStyle="italic">
        OP
      </text>
      <text x="81" y="211">
        Optimism
      </text>
      <g transform="translate(244 206) scale(.29)" color="var(--ck-violet)">
        <Ether />
      </g>
      <text x="267" y="211">
        Ethereum
      </text>
    </Figure>
  );
}

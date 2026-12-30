import type { ReactNode } from "react";

export function LocalMint(): ReactNode {
  return (
    <ol className="mint-flow">
      <li>
        <svg viewBox="0 0 200 156" aria-hidden="true">
          <path stroke="none" fill="var(--shade)" d="M31 114 114 92l61 24-86 24z" />
          <path fill="var(--tint)" d="M38 63q0-8 9-10l89-23 21 11v72l-94 21-25-11Z" />
          <path d="m48 59 87-22 13 6-87 24Z" fill="var(--paper)" />
          <g transform="translate(-7 -10) rotate(-11 108 49)">
            <circle cx="114" cy="50" r="32" fill="var(--violet)" />
            <circle cx="108" cy="50" r="32" fill="var(--paper)" />
            <circle cx="108" cy="50" r="27" stroke="var(--violet)" strokeDasharray="1 3" />
            <path
              fill="var(--violet)"
              stroke="none"
              d="m108 29 12 20-12 7-12-7zm0 30 12-7-12 15-12-15z"
            />
            <path
              fill="var(--paper)"
              opacity=".45"
              stroke="none"
              d="M108 29v27l-12-7zm0 30v8L96 52z"
            />
          </g>
          <path fill="var(--violet)" d="m38 59 23 10v65l-23-11Z" />
          <path fill="var(--paper)" d="m61 69 101-25v65l-101 25Z" />
          <path stroke="var(--violet)" strokeDasharray="3 4" d="m68 74 87-22v52l-87 22Z" />
          <path fill="var(--tint)" d="m141 76 27-7v21l-27 7q-10 2-10-8t10-13Z" />
          <circle cx="142" cy="86" r="3" fill="var(--violet)" stroke="none" />
          <path
            d="M93 112c-12 0-17-11-9-23q0 6 4 6c-3-8 7-12 6-19 9 4 5 14 10 16l3-6c5 11-1 23-14 26Z"
            fill="var(--violet)"
            stroke="none"
          />
          <path d="M93 112q-8-2 0-15 10 10 0 15Z" stroke="none" fill="var(--paper)" />
        </svg>
        <div>
          <strong>Fund the wallet</strong>
          <code>cropskit dev fund</code>
        </div>
      </li>
      <li>
        <svg viewBox="0 0 200 156" aria-hidden="true">
          <path stroke="none" fill="var(--shade)" d="m33 116 129 14 17-9-124-15Z" />
          <g transform="matrix(1 .09 0 1 30 17)">
            <path d="m0 8 10-6h136v98l-10 6H0Z" fill="var(--tint)" />
            <path d="m136 8 10-6m-10 6v98l10-6V2Z" fill="var(--violet)" />
            <path d="M0 8h136v98H0Z" fill="var(--paper)" />
            <path d="M0 25h136" />
            <path d="M10 16h1m6 0h1m6 0h1" strokeWidth="3" strokeLinecap="round" />
            <path fill="var(--tint)" d="M12 37h52v56H12Z" />
            <path
              fill="var(--violet)"
              stroke="none"
              d="M36 85V70H26v-5h-5V55h10v5h5v5h5V55h5v-5h10v10h-5v5H41v20z"
            />
            <path d="M76 44h43m-43 10h27" strokeWidth="3" />
            <path fill="var(--violet)" stroke="none" d="M76 68h48v19l-6 6H76Z" />
            <text
              x="100"
              y="85"
              stroke="none"
              textAnchor="middle"
              fontSize="13"
              fontWeight="600"
              fill="var(--color-fd-primary-foreground)"
            >
              Mint
            </text>
            <path fill="var(--paper)" d="m110 86 30 15-12 3 8 14-7 4-8-15-8 10Z" />
          </g>
        </svg>
        <div>
          <strong>Mint from your app</strong>
          <code>mint()</code>
        </div>
      </li>
      <li>
        <svg viewBox="0 0 200 156" aria-hidden="true">
          <path stroke="none" fill="var(--shade)" d="m31 106 71-36 72 36-72 37Z" />
          {[44, 22, 0].map((y) => (
            <g key={y} transform={`translate(0 ${y})`}>
              <path fill="var(--tint)" d="m30 51 70 35 70-35v12l-70 35-70-35Z" />
              <path fill="var(--violet)" d="m100 86 70-35v12l-70 35Z" />
              <path fill="var(--paper)" d="m30 51 70-35 70 35-70 35Z" />
              <path d="m40 62 1 .5m5 2.5 1 .5m5 2.5 1 .5" strokeWidth="2.5" strokeLinecap="round" />
            </g>
          ))}
          <g transform="matrix(1 .5 -1 .5 100 51)" strokeWidth="3.5" stroke="var(--violet)">
            <path d="M-8-16h-4q-5 0-5 6v5q0 5-6 5 6 0 6 5v5q0 6 5 6h4M8-16h4q5 0 5 6v5q0 5 6 5-6 0-6 5v5q0 6-5 6H8" />
          </g>
          <circle
            cx="154"
            cy="110"
            r="21"
            fill="var(--paper)"
            stroke="var(--jade)"
            strokeWidth="2"
          />
          <path d="m144 110 7 7 13-15" strokeWidth="3" stroke="var(--jade)" />
        </svg>
        <div>
          <strong>Check the contract</strong>
          <code>balanceOf(wallet) → 1</code>
        </div>
      </li>
    </ol>
  );
}

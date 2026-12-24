import { useState, type ReactNode } from "react";
import { Figure } from "./Figure";

const installed = ["MetaMask", "Rainbow", "Rabby"] as const;
type Wallet = (typeof installed)[number];
type Mode = "problem" | "solved";

function Mark({ wallet }: { wallet: Wallet }): ReactNode {
  switch (wallet) {
    case "MetaMask":
      return (
        <g>
          <path fill="#f5841f" d="M-10-10 0-5 10-10 8 0 10 7 4 7 0 10-4 7-10 7-8 0Z" />
          <path fill="#ad4519" d="M-10-10-2-3-8 0ZM10-10 2-3 8 0ZM-4 7 0 4 4 7 0 10Z" />
          <path fill="#282433" d="M-6 0-2 1-1 4ZM6 0 2 1 1 4ZM-2 6H2L0 8Z" />
        </g>
      );
    case "Rainbow":
      return (
        <g>
          <rect x="-10" y="-10" width="20" height="20" rx="6" fill="#215cff" />
          <path stroke="#ff5458" strokeWidth="3" d="M-8-6A14 14 0 0 1 6 8" />
          <path stroke="#ffde54" strokeWidth="3" d="M-8-3A11 11 0 0 1 3 8" />
          <path stroke="#57eeaa" strokeWidth="3" d="M-8 0A8 8 0 0 1 0 8" />
        </g>
      );
    case "Rabby":
      return (
        <g>
          <path fill="#8595ff" d="M-11 2Q-8-6 3-4Q10-8 11-4L7 1Q8 7 1 8L-4 6-10 8-7 3Z" />
          <path fill="#5364e6" d="M-3-3Q2-11 10-8L3-3Q8 2 3 6Q4 0-3-3" />
          <circle cx="-5" cy="0" r="1.2" fill="#20212e" />
        </g>
      );
  }
}

function WalletRow({
  wallet,
  y,
  picked,
}: {
  wallet: Wallet;
  y: number;
  picked: boolean;
}): ReactNode {
  return (
    <g transform={`translate(${picked ? 263 : 19} ${y})`}>
      <rect width="118" height="34" y="-17" rx="6" fill="var(--ck-paper)" stroke="var(--ck-line)" />
      <g transform="translate(19 0)">
        <Mark wallet={wallet} />
      </g>
      <text x="36" y="5">
        {wallet}
      </text>
    </g>
  );
}

function SeparateChannels(): ReactNode {
  return (
    <>
      <text x="200" y="39" textAnchor="middle" className="ck-mono" color="var(--ck-violet)">
        EIP-6963
      </text>
      <rect
        x="255"
        y="50"
        width="134"
        height="142"
        rx="10"
        fill="var(--ck-tint)"
        stroke="var(--ck-violet)"
      />
      <g className="ck-channels">
        {installed.map((wallet, i) => {
          const y = 79 + i * 42;
          return (
            <g key={wallet}>
              <g transform={`translate(137 ${y})`} stroke="var(--ck-violet)">
                <path d="M0 0H118M112-5 118 0 112 5" />
                <path className="ck-flow" d="M0 0H117" pathLength="100" />
                <circle r="3" fill="var(--ck-paper)" />
                <circle cx="63" r="10" fill="var(--ck-paper)" stroke="var(--ck-green)" />
                <path d="m58 0 3 3 6-6" stroke="var(--ck-green)" strokeWidth="1.8" />
              </g>
              <WalletRow wallet={wallet} picked y={y} />
            </g>
          );
        })}
      </g>
      <path stroke="var(--ck-sky)" d="M227 222H310l12-12v-18m-5 6 5-6 5 6" />
      <path
        className="ck-flow"
        stroke="var(--ck-sky)"
        pathLength="100"
        d="M227 222H310l12-12v-18"
      />
      <rect
        x="19"
        y="206"
        width="208"
        height="32"
        rx="6"
        fill="var(--ck-wash)"
        stroke="var(--ck-line)"
      />
      <text x="123" y="227" textAnchor="middle">
        Privy · Safe · Base Account
      </text>
    </>
  );
}

function SharedSlot(): ReactNode {
  return (
    <>
      <g stroke="var(--ck-red)">
        <path d="M137 79h22l41 42H263M137 163h22l41-42H137" />
        <path className="ck-flow" pathLength="100" d="M137 79h22l41 42" />
        <path className="ck-flow" pathLength="100" d="M137 163h22l41-42" />
        <path d="M257 116l6 5-6 5M200 142v35" />
        <path className="ck-glow" strokeWidth="2" d="M200 89v10m-22-7 9 12m36-10-11 10m6 32 9 10" />
        <path fill="var(--ck-paper)" d="m200 103 18 18-18 18-18-18Z" />
        <path fill="#ff9f36" d="m204 109-11 14h6l-3 10 11-14h-6Z" />
      </g>
      <WalletRow wallet="Rainbow" picked y={121} />
      <text className="ck-mono" x="200" y="192" textAnchor="middle" color="var(--ck-red)">
        window.ethereum
      </text>
      <text x="200" y="226" textAnchor="middle">
        One shared slot. The last wallet wins.
      </text>
    </>
  );
}

export function DiscoveryIllustration({ mode }: { mode?: Mode } = {}): ReactNode {
  const [selection, setSelection] = useState<Mode>("solved");
  const solved = (mode ?? selection) === "solved";
  return (
    <Figure
      label={
        solved
          ? "Each installed wallet announces itself through EIP-6963. The picker shows each wallet once and also accepts external wallets."
          : "Three wallets overwrite one shared window.ethereum slot. Only the last wallet appears in the picker."
      }
      controls={
        mode === undefined && (
          <>
            <button type="button" aria-pressed={!solved} onClick={() => setSelection("problem")}>
              Before
            </button>
            <button type="button" aria-pressed={solved} onClick={() => setSelection("solved")}>
              With cropskit
            </button>
          </>
        )
      }
    >
      <text x="78" y="39" textAnchor="middle" className="ck-caption">
        3 INSTALLED
      </text>
      <text x="322" y="39" textAnchor="middle" className="ck-caption">
        {solved ? "3 IN PICKER" : "1 IN PICKER"}
      </text>
      {installed.map((wallet, i) => (
        <WalletRow key={wallet} wallet={wallet} picked={false} y={79 + i * 42} />
      ))}
      {solved ? <SeparateChannels /> : <SharedSlot />}
    </Figure>
  );
}

import { useState, type ReactNode } from "react";
import { Figure } from "./Figure";

const wire = "M86 129H314";

export function QuietWireIllustration({ active }: { active?: boolean } = {}): ReactNode {
  const [sending, setSending] = useState(false);
  const awake = active ?? sending;
  return (
    <Figure
      label={
        awake
          ? "User click initializes the wallet transport."
          : "Zero network requests before user intent."
      }
      controls={
        active === undefined && (
          <button type="button" onClick={() => setSending(true)}>
            Simulate click
          </button>
        )
      }
    >
      <g stroke="var(--ck-line)">
        <path
          d="M40 52H360M40 206H360M40 90H360M40 168H360M120 52V206M160 52V206M200 52V206M240 52V206M280 52V206"
          strokeDasharray="3 4"
        />
        <path d="M40 75H90L112 97H143M40 192H90L121 161H143M360 75H310L288 97H257M360 192H310L279 161H257" />
        {[143, 257].map((x) => (
          <g key={x}>
            <circle cx={x} cy="97" r="3" />
            <circle cx={x} cy="161" r="3" />
          </g>
        ))}
      </g>
      <g stroke="var(--ck-rule)">
        <path d="M190 52h20m-10-5v10m-10 149h20m-10-5v10M38 39V30H47M353 30H362V39M38 219V228H47M353 228H362V219" />
        <path d="M100 125v8m20-8v8m20-8v8m20-8v8m20-8v8m20-12v16m20-12v8m20-8v8m20-8v8m20-8v8m20-8v8" />
      </g>
      <path d={wire} stroke="var(--ck-violet)" strokeWidth="1.6" />
      <g stroke="var(--ck-rule)" fill="var(--ck-paper)">
        <path d="M29 99H77L87 109V159H39L29 149Z" />
        <path d="M313 99H361L371 109V159H323L313 149Z" />
      </g>
      <g stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
        <path d="M45 117 70 128 60 131 67 141 62 144 55 134 51 143Z" fill="var(--ck-tint)" />
        <path d="M355 121H330V138Q330 141 333 141H355V121L351 116 330 121M355 127H346V134H355" />
      </g>
      <text x="58" y="181" className="ck-caption" textAnchor="middle">
        APP
      </text>
      <text x="342" y="181" className="ck-caption" textAnchor="middle">
        WALLET
      </text>
      <g fill="var(--ck-violet)">
        <circle cx="87" cy="129" r="4" />
        <circle cx="313" cy="129" r="4" />
      </g>
      {awake && (
        <g className="ck-pulse" onAnimationEnd={() => setSending(false)}>
          <path
            d="M-37 0H-15L-9-13-5 0 0-38 6 22 11 0H36"
            stroke="var(--ck-paper)"
            strokeWidth="5"
          />
          <path
            d="M-37 0H-15L-9-13-5 0 0-38 6 22 11 0H36"
            stroke="var(--ck-violet)"
            strokeWidth="2.5"
          />
        </g>
      )}
      <text className="ck-mono" x="200" y="33" textAnchor="middle" color="var(--ck-green)">
        {awake ? "Transport initialized" : "0 idle requests · standby"}
      </text>
      <text x="200" y="232" textAnchor="middle" color="var(--ck-muted)">
        {awake ? "Connection request sent" : "Idle until user intent"}
      </text>
    </Figure>
  );
}

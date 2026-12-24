import type { ReactNode } from "react";
import { Figure } from "./Figure";

export function MinimalSetupIllustration(): ReactNode {
  return (
    <Figure label="ConnectButton mounts directly inside your existing WagmiProvider with no extra wrapper context.">
      <g className="ck-setup" textAnchor="middle">
        <g stroke="var(--ck-line)">
          <path d="M38 42H22V188H38M362 42H378V188H362" />
          <path d="M88 59V226M312 59V226M42 112H358M200 58V164" strokeDasharray="3 4" />
          <path d="M34 220H366M42 215v10m316-10v10" />
        </g>
        <text className="ck-mono" x="200" y="47">
          {"<WagmiProvider "}
          <tspan color="var(--ck-muted)">{"config={config}"}</tspan>
          {">"}
        </text>
        <g stroke="var(--ck-rule)">
          <path d="M34 163H366V201L358 209H42L34 201Z" fill="var(--ck-wash)" />
          <path d="M34 163L44 153H180L190 163H210L220 153H356L366 163Z" fill="var(--ck-paper)" />
          <path d="M47 189h34m238 0h34M47 183h34m238 0h34" />
          <path d="M34 163H180M220 163H366" stroke="var(--ck-ink)" />
        </g>
        <text className="ck-mono" x="200" y="192">
          {"</WagmiProvider>"}
        </text>
        <g stroke="var(--ck-violet)" strokeWidth="1.5">
          <path d="M60 84V128m-6-6 6 6 6-6M340 84V128m-6-6 6 6 6-6" />
          <g className="ck-plug">
            <path d="M188 132V159L192 163H208L212 159V132" fill="var(--ck-tint)" />
            <path d="M196 139v13m8-13v13" />
            <path d="M88 103L100 91H312V129L300 141H88Z" fill="var(--ck-tint)" />
            <path d="M88 95L100 83H312V121L300 133H88Z" fill="var(--ck-violet)" />
            <path d="M300 133v8m12-20v8" />
            <text className="ck-mono" x="200" y="114" color="var(--ck-paper)" stroke="none">
              {"<ConnectButton />"}
            </text>
          </g>
          <path className="ck-contact" d="M180 153L190 163H210L220 153" strokeWidth="3" />
        </g>
      </g>
    </Figure>
  );
}

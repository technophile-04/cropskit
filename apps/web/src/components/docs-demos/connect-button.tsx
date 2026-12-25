import "@cropskit/ui/styles.css";
import { ConnectButton } from "@cropskit/ui";
import { type ReactNode, useRef, useState } from "react";
import { DemoStage } from "@/components/demo-stage";
import { Toggle } from "@/components/toggle";
import { returningApp } from "@/lib/sandbox/demo-app";
import { VITALIK } from "@/lib/sandbox/demo-chain";
import { Sandbox } from "@/lib/sandbox/sandbox";

const namedApp = () => returningApp({ accounts: [VITALIK] });

/** The two props that look something up. */
export default function ConnectButtonProps(): ReactNode {
  const stage = useRef<HTMLDivElement>(null);
  const [resolveEns, setResolveEns] = useState(true);
  const [showBalance, setShowBalance] = useState(true);
  return (
    <DemoStage
      ref={stage}
      controls={
        <>
          <Toggle isOn={resolveEns} onChange={setResolveEns}>
            resolveEns
          </Toggle>
          <Toggle isOn={showBalance} onChange={setShowBalance}>
            showBalance
          </Toggle>
        </>
      }
      note="Press the button to open the account, where the balance is. Both answers come from a chain inside this page."
    >
      <Sandbox create={namedApp}>
        {() => (
          <ConnectButton
            resolveEns={resolveEns}
            showBalance={showBalance}
            portalContainer={stage}
          />
        )}
      </Sandbox>
    </DemoStage>
  );
}

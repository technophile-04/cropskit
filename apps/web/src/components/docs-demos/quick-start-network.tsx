import "@cropskit/ui/styles.css";
import { ConnectButton, NetworkSwitcher } from "@cropskit/ui";
import { type ReactNode, useRef } from "react";
import { base } from "wagmi/chains";
import { DemoStage } from "@/components/demo-stage";
import { demoApp } from "@/lib/sandbox/demo-app";
import { Sandbox } from "@/lib/sandbox/sandbox";
import { ScanButton } from "@/lib/sandbox/scan-button";

/** The two components of the registry's quick start, from the package that the blocks mirror. */
export default function QuickStartNetwork(): ReactNode {
  const stage = useRef<HTMLDivElement>(null);
  return (
    <Sandbox create={demoApp}>
      {({ scan }) => (
        <DemoStage
          ref={stage}
          note="Shown with the packaged components, which the registry blocks mirror. Each Wallet connects on Ethereum, so the switcher asks for Base."
        >
          <ConnectButton portalContainer={stage} />
          <NetworkSwitcher chainId={base.id} />
          <ScanButton stage={stage} onScan={scan}>
            Simulate phone scan
          </ScanButton>
        </DemoStage>
      )}
    </Sandbox>
  );
}

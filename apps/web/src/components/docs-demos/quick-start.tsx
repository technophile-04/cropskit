import "@cropskit/ui/styles.css";
import { ConnectButton } from "@cropskit/ui";
import { type ReactNode, useRef } from "react";
import { DemoStage } from "@/components/demo-stage";
import { demoApp } from "@/lib/sandbox/demo-app";
import { Sandbox } from "@/lib/sandbox/sandbox";
import { ScanButton } from "@/lib/sandbox/scan-button";

/** The one component of a quick start, with wallets that need no extension. */
export default function QuickStart(): ReactNode {
  const stage = useRef<HTMLDivElement>(null);
  return (
    <Sandbox create={demoApp}>
      {({ scan }) => (
        <DemoStage
          ref={stage}
          note="Scripted wallets on a chain inside this page. Your extensions stay out of it, and no request leaves the page."
        >
          <ConnectButton portalContainer={stage} />
          <ScanButton stage={stage} onScan={scan}>
            Simulate phone scan
          </ScanButton>
        </DemoStage>
      )}
    </Sandbox>
  );
}

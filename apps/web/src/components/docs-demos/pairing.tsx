import "@cropskit/ui/styles.css";
import { useConnectDialog } from "@cropskit/react";
import { type ReactNode, useEffect, useEffectEvent, useRef } from "react";
import { useConnectors } from "wagmi";
import { DemoStage } from "@/components/demo-stage";
import { WalletPanels } from "@/components/wallet-panels";
import { sandboxConfig } from "@/lib/sandbox/config";
import { demoPhone } from "@/lib/sandbox/demo-wallets";
import { Sandbox } from "@/lib/sandbox/sandbox";
import { ScanButton } from "@/lib/sandbox/scan-button";

function phoneApp() {
  const { connector, scan } = demoPhone();
  return { config: sandboxConfig({ connectors: [connector] }), scan };
}

/** A pairing from the code to the account, with a phone that lives in this page. */
export default function Pairing(): ReactNode {
  const stage = useRef<HTMLDivElement>(null);
  return (
    <Sandbox create={phoneApp}>
      {({ scan }) => (
        <DemoStage
          ref={stage}
          note="The code is real, but its URI leads nowhere. The button stands in for a phone that scans it and approves."
        >
          <PairingPanels />
          <ScanButton stage={stage} onScan={scan}>
            Simulate phone scan
          </ScanButton>
        </DemoStage>
      )}
    </Sandbox>
  );
}

/** Asks for a code at once, instead of when the user picks the phone. */
function PairingPanels(): ReactNode {
  const dialog = useConnectDialog();
  const [phone] = useConnectors();
  const pair = useEffectEvent(() => phone && dialog.choose(phone));
  useEffect(() => pair(), []);
  return <WalletPanels dialog={dialog} />;
}

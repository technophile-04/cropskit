import "@cropskit/ui/styles.css";
import { useConnectDialog } from "@cropskit/react";
import { type ReactNode, type RefObject, useEffect, useEffectEvent, useRef } from "react";
import { useConnectors } from "wagmi";
import { DemoStage } from "@/components/demo-stage";
import { WalletPanels } from "@/components/wallet-panels";
import { sandboxConfig } from "@/lib/sandbox/config";
import { demoPhone } from "@/lib/sandbox/demo-wallets";
import { Sandbox } from "@/lib/sandbox/sandbox";
import { ScanButton } from "@/lib/sandbox/scan-button";

function phoneApp() {
  const phone = demoPhone();
  return { config: sandboxConfig({ connectors: [phone] }), scan: () => phone.approve() };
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
          <PairingPanels stage={stage} />
          <ScanButton stage={stage} onScan={scan}>
            Simulate phone scan
          </ScanButton>
        </DemoStage>
      )}
    </Sandbox>
  );
}

/** Asks for a code once it is in view, because each code expires. The user picks nothing. */
function PairingPanels({ stage }: { stage: RefObject<HTMLElement | null> }): ReactNode {
  const dialog = useConnectDialog();
  const [phone] = useConnectors();
  const pair = useEffectEvent(() => {
    if (phone && dialog.view.name === "picker") dialog.choose(phone);
  });
  useEffect(() => {
    if (!stage.current) return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        observer.disconnect();
        pair();
      },
      { threshold: 0.25 },
    );
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, [stage]);
  return <WalletPanels dialog={dialog} />;
}

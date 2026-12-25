import "@cropskit/ui/styles.css";
import { useConnectDialog } from "@cropskit/react";
import { type ReactNode, useRef, useState } from "react";
import { DemoStage } from "@/components/demo-stage";
import { Toggle } from "@/components/toggle";
import { WalletPanels } from "@/components/wallet-panels";
import { demoApp } from "@/lib/sandbox/demo-app";
import { Sandbox } from "@/lib/sandbox/sandbox";
import { ScanButton } from "@/lib/sandbox/scan-button";

/** The `LoginPage` of the page, with a way to close either panel. */
export default function Panels(): ReactNode {
  const stage = useRef<HTMLDivElement>(null);
  const [canClose, setCanClose] = useState(false);
  return (
    <DemoStage
      ref={stage}
      controls={
        <Toggle isOn={canClose} onChange={setCanClose}>
          onClose
        </Toggle>
      }
      note="Choose a Wallet, and the account takes the place of the list. With onClose, both panels get a close button, and the page decides what it does."
    >
      <Sandbox create={demoApp}>
        {({ scan }) => (
          <>
            <LoginPage canClose={canClose} />
            <ScanButton stage={stage} onScan={scan}>
              Simulate phone scan
            </ScanButton>
          </>
        )}
      </Sandbox>
    </DemoStage>
  );
}

function LoginPage({ canClose }: { canClose: boolean }): ReactNode {
  const dialog = useConnectDialog();
  const [isClosed, setIsClosed] = useState(false);
  return isClosed ? (
    <button type="button" className="preview-button" onClick={() => setIsClosed(false)}>
      Open the panel
    </button>
  ) : (
    <WalletPanels
      dialog={dialog}
      resolveEns
      onClose={canClose ? () => setIsClosed(true) : undefined}
    />
  );
}

import "@cropskit/ui/styles.css";
import { useConnectDialog } from "@cropskit/react";
import { ConnectButton, NetworkSwitcher } from "@cropskit/ui";
import { Link } from "@tanstack/react-router";
import { type ReactNode, type RefObject, useRef, useState } from "react";
import { mainnet } from "wagmi/chains";
import { Choice } from "@/components/choice";
import { DemoStage } from "@/components/demo-stage";
import { WalletPanels } from "@/components/wallet-panels";
import { HOSTILE_APPS, type HostileId } from "@/lib/sandbox/hostile-apps";
import { Sandbox } from "@/lib/sandbox/sandbox";

const WALLETS: Record<HostileId, { name: string; note: string }> = {
  hung: {
    name: "Hung",
    note: "The last-used Wallet never says whether it knows the site. The button waits 3 seconds, then lets the user choose.",
  },
  locked: {
    name: "Locked",
    note: "Choose the Wallet, and its unlock prompt stays open. After 4 seconds the panel says where to look.",
  },
  rejecting: {
    name: "Rejecting",
    note: "Choose the Wallet, and the user declines. The panel offers another try with the same Wallet.",
  },
  wrongChain: {
    name: "Wrong chain",
    note: "Choose the Wallet, and it connects on chain 999999. The notice asks for a network that the app has.",
  },
  delayed: {
    name: "Delayed",
    note: "The extension announces itself after 1.5 seconds. Until then the panel has no Wallet to list.",
  },
};

/** An app that one Hostile Wallet at a time tries to break. */
export default function HostileWallets(): ReactNode {
  const stage = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState<{ id: HostileId; count: number }>({ id: "hung", count: 0 });
  const start = (id: HostileId): void => setRun({ id, count: run.count + 1 });
  return (
    <DemoStage
      ref={stage}
      controls={
        <>
          <Choice label="Hostile Wallet" options={WALLETS} value={run.id} onChange={start} />
          <button type="button" onClick={() => start(run.id)}>
            Start over
          </button>
        </>
      }
      note={WALLETS[run.id].note}
      footer={
        <>
          The <Link to="/lab">Lab</Link> plays these by itself and checks each step.
        </>
      }
    >
      <Sandbox key={run.count} create={HOSTILE_APPS[run.id]}>
        {() => <App portal={stage} />}
      </Sandbox>
    </DemoStage>
  );
}

function App({ portal }: { portal: RefObject<HTMLElement | null> }): ReactNode {
  const dialog = useConnectDialog();
  return (
    <>
      <ConnectButton portalContainer={portal} />
      <WalletPanels dialog={dialog} />
      <NetworkSwitcher chainId={mainnet.id} />
    </>
  );
}

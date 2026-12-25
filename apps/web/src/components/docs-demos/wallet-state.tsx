import "@cropskit/ui/styles.css";
import { disconnectWallet, type WalletState } from "@cropskit/core";
import { useWallet } from "@cropskit/react";
import { hungAuthorizedWallet, type MockWallet } from "@cropskit/testing";
import { ConnectButton } from "@cropskit/ui";
import { type ReactNode, useRef, useState } from "react";
import { useConfig } from "wagmi";
import { connect } from "wagmi/actions";
import { mainnet } from "wagmi/chains";
import { Choice } from "@/components/choice";
import { DemoStage } from "@/components/demo-stage";
import { sandboxConfig } from "@/lib/sandbox/config";
import { icon } from "@/lib/sandbox/demo-wallets";
import { Sandbox } from "@/lib/sandbox/sandbox";

type Status = WalletState["status"];

const STATES: Record<Status, { name: Status; note: string }> = {
  loading: {
    name: "loading",
    note: "The page asks the last-used Wallet for its session. This one never answers, so the restore gives up after 3 seconds.",
  },
  disconnected: {
    name: "disconnected",
    note: "There is no session. The button opens the wallet list.",
  },
  connected: {
    name: "connected",
    note: "The Wallet is on Ethereum, which is in the config. The button shows the account.",
  },
  "unsupported-chain": {
    name: "unsupported-chain",
    note: "The Wallet is on chain 999999, which is missing from the config. isConnected in wagmi is still true.",
  },
};

const newWallet = (): MockWallet =>
  hungAuthorizedWallet({
    id: "sandbox",
    name: "Sandbox Browser",
    icon: icon("#0f6e6e", "M7 8h18v16H7zm0 5h18M10 10.5h1.5m2 0h1.5"),
  });

function firstVisit() {
  const wallet = newWallet();
  return { wallet, config: sandboxConfig({ connectors: [wallet] }) };
}
/** The Wallet was used before, and does not say whether it still knows the site. */
function returnVisit() {
  const wallet = newWallet();
  return { wallet, config: sandboxConfig({ connectors: [wallet], recent: "sandbox" }) };
}

/** Takes an app to each of the four states of `useWallet`. */
export default function WalletStateDemo(): ReactNode {
  const [reloads, setReloads] = useState(0);
  return (
    <Sandbox key={reloads} create={reloads === 0 ? firstVisit : returnVisit}>
      {({ wallet }) => <States wallet={wallet} onReload={() => setReloads(reloads + 1)} />}
    </Sandbox>
  );
}

type StatesProps = { wallet: MockWallet; onReload: () => void };

function States({ wallet, onReload }: StatesProps): ReactNode {
  const stage = useRef<HTMLDivElement>(null);
  const config = useConfig();
  const { status } = useWallet();

  const goTo = async (next: Status): Promise<void> => {
    if (next === "loading") {
      onReload();
      return;
    }
    if (next === "disconnected") {
      await disconnectWallet(config);
      return;
    }
    wallet.emitChainChanged(next === "connected" ? mainnet.id : 999_999);
    const [connector] = config.connectors;
    if (connector && config.state.status !== "connected") await connect(config, { connector });
  };
  return (
    <DemoStage
      ref={stage}
      controls={
        <Choice
          label="useWallet().status"
          options={STATES}
          value={status}
          onChange={(next) => void goTo(next)}
        />
      }
      note={STATES[status].note}
    >
      <ConnectButton portalContainer={stage} />
    </DemoStage>
  );
}

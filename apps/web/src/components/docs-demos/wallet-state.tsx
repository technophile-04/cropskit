import "@cropskit/ui/styles.css";
import { disconnectWallet, type WalletState } from "@cropskit/core";
import { hungAuthorizedWallet } from "@cropskit/testing";
import { ConnectButton } from "@cropskit/ui";
import { type ReactNode, useCallback, useRef, useState } from "react";
import { connect } from "wagmi/actions";
import { mainnet } from "wagmi/chains";
import { Choice } from "@/components/choice";
import { DemoStage } from "@/components/demo-stage";
import { sandboxConfig } from "@/lib/sandbox/config";
import { VITALIK } from "@/lib/sandbox/demo-chain";
import { SANDBOX_BROWSER } from "@/lib/sandbox/demo-wallets";
import { Sandbox } from "@/lib/sandbox/sandbox";
import { useStage } from "@/lib/sandbox/use-slot";

type Status = WalletState["status"];

const STATES: Record<Status, { name: Status; note: string }> = {
  loading: {
    name: "loading",
    note: "The page asks the last-used Wallet for its session. This one never answers, so the restore gives up after 3 seconds.",
  },
  disconnected: {
    name: "disconnected",
    note: "There is no session. The button opens the connect dialog.",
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

/** The Wallet was used before if `isReturning`, and does not say whether it still knows the site. */
function visit(isReturning: boolean) {
  const wallet = hungAuthorizedWallet({ ...SANDBOX_BROWSER, accounts: [VITALIK] });
  const recent = isReturning ? { recent: SANDBOX_BROWSER.id } : {};
  return { wallet, config: sandboxConfig({ connectors: [wallet], ...recent }) };
}

const STATE = ["data-state"];
const isStatus = (state: string | undefined): state is Status =>
  state !== undefined && state in STATES;
/** What the button says about its app, which starts over without the controls. */
function statusIn(stage: HTMLElement): Status | undefined {
  const button = stage.querySelector<HTMLElement>('[data-slot="connect-button"]');
  const state = button?.dataset.state;
  return isStatus(state) ? state : undefined;
}

/** Takes an app to each of the four states of `useWallet`. */
export default function WalletStateDemo(): ReactNode {
  const stage = useRef<HTMLDivElement>(null);
  const app = useRef<ReturnType<typeof visit>>(undefined);
  const [reloads, setReloads] = useState(0);
  const create = useCallback(() => (app.current = visit(reloads > 0)), [reloads]);
  const status = useStage(stage, statusIn, STATE) ?? (reloads === 0 ? "disconnected" : "loading");

  const goTo = async (next: Status): Promise<void> => {
    if (next === "loading") {
      setReloads(reloads + 1);
      return;
    }
    if (!app.current) return;
    const { config, wallet } = app.current;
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
      <Sandbox key={reloads} create={create}>
        {() => <ConnectButton resolveEns portalContainer={stage} />}
      </Sandbox>
    </DemoStage>
  );
}

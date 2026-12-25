import "@cropskit/ui/styles.css";
import type { WalletState } from "@cropskit/core";
import { useWallet } from "@cropskit/react";
import type { MockWallet } from "@cropskit/testing";
import { NetworkSwitcher } from "@cropskit/ui";
import { type ReactNode, useState } from "react";
import { base, mainnet, sepolia } from "wagmi/chains";
import { Choice } from "@/components/choice";
import { DemoStage } from "@/components/demo-stage";
import { returningApp } from "@/lib/sandbox/demo-app";
import { Sandbox } from "@/lib/sandbox/sandbox";

const NETWORKS = {
  [mainnet.id]: { name: "Ethereum" },
  [base.id]: { name: "Base" },
  [sepolia.id]: { name: "Sepolia" },
  999_999: { name: "Chain 999999" },
};

const CHAIN_IDS = { base: { name: "base.id" }, none: { name: "not set" } };

/** `BaseOnly`, and the list that it is without `chainId`. */
export default function NetworkSwitcherDemo(): ReactNode {
  return <Sandbox create={returningApp}>{({ wallet }) => <Demo wallet={wallet} />}</Sandbox>;
}

function Demo({ wallet }: { wallet: MockWallet }): ReactNode {
  const [prop, setProp] = useState<keyof typeof CHAIN_IDS>("base");
  const state = useWallet();
  const chainId = chainOf(state);
  return (
    <DemoStage
      controls={
        <>
          <Choice
            label="Network in the Wallet"
            options={NETWORKS}
            value={`${chainId}`}
            onChange={(id) => wallet.emitChainChanged(Number(id))}
          />
          <Choice label="chainId" options={CHAIN_IDS} value={prop} onChange={setProp} />
        </>
      }
      note={noteOn(prop === "base", chainId === base.id)}
    >
      <div className="preview-column">
        <NetworkSwitcher chainId={prop === "base" ? base.id : undefined} />
      </div>
    </DemoStage>
  );
}

type NetworkId = keyof typeof NETWORKS;

const isOffered = (chainId: number): chainId is NetworkId => chainId in NETWORKS;

/** Where the Wallet is. It starts on Ethereum, and says so once its session is back. */
function chainOf(state: WalletState): NetworkId {
  if (state.status === "unsupported-chain") return 999_999;
  return state.status === "connected" && isOffered(state.chain.id) ? state.chain.id : mainnet.id;
}

function noteOn(needsBase: boolean, isOnBase: boolean): string {
  if (!needsBase) return "Every configured chain, with the current one marked.";
  return isOnBase
    ? "The Wallet is on the chain that this view needs, so there is nothing to show."
    : "The Wallet is on another chain than this view needs, so it offers to switch.";
}

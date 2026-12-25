import "@cropskit/ui/styles.css";
import { useWallet } from "@cropskit/react";
import { mockWallet, type MockWallet } from "@cropskit/testing";
import type { ReactNode } from "react";
import { base, mainnet } from "wagmi/chains";
import { Choice } from "@/components/choice";
import { DemoStage } from "@/components/demo-stage";
import { sandboxConfig } from "@/lib/sandbox/config";
import { answerLater } from "@/lib/sandbox/hostile-apps";
import { Sandbox } from "@/lib/sandbox/sandbox";
import { SendForm } from "./send-form";

/** Someone who connected on Ethereum on an earlier visit. */
function returnVisit() {
  const wallet = mockWallet({ id: "sandbox", isAuthorized: true, onSwitchChain: answerLater });
  return { wallet, config: sandboxConfig({ connectors: [wallet], recent: "sandbox" }) };
}

/** The form of the page, live. */
export default function NetworkForm(): ReactNode {
  return <Sandbox create={returnVisit}>{({ wallet }) => <Form wallet={wallet} />}</Sandbox>;
}

const NETWORKS = { ethereum: { name: "Ethereum" }, base: { name: "Base" } };

function Form({ wallet }: { wallet: MockWallet }): ReactNode {
  const state = useWallet();
  const isOnBase = state.status === "connected" && state.chain.id === base.id;
  return (
    <DemoStage
      controls={
        <Choice
          label="Network in the Wallet"
          options={NETWORKS}
          value={isOnBase ? "base" : "ethereum"}
          onChange={(id) => wallet.emitChainChanged(id === "base" ? base.id : mainnet.id)}
        />
      }
      note="Type an amount, then switch. The notice comes and goes above the field, and the amount stays."
    >
      {/* An example has nowhere to send to. */}
      <div className="preview-form" onSubmit={(event) => event.preventDefault()}>
        <SendForm />
      </div>
    </DemoStage>
  );
}

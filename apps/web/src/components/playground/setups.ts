import { wrongChainWallet } from "@cropskit/testing";
import { walletConnectWallet } from "@cropskit/walletconnect";
import { type Config, createConfig, createStorage, http } from "wagmi";
import { base, mainnet, sepolia } from "wagmi/chains";
import { sandboxConfig } from "@/lib/sandbox/config";
import { demoWallets } from "@/lib/sandbox/demo-wallets";
import { answerLater, HOSTILE_APPS } from "@/lib/sandbox/hostile-apps";
import type { EdgeCaseId } from "./state-ids";

/** Which wallets the stage offers: the visitor's own, or ones that live in this page. */
export type Source = "yours" | "sandbox";

/**
 * Scaffold-ETH 2's WalletConnect project, which its apps share. For this site alone: an app needs
 * one of its own, and no `@cropskit/*` package may bring one along.
 */
const RELAY_PROJECT_ID = "3a8170812b534d0ff9d794f19a901d64";

export type Setup = {
  config: Config;
  /** Stands in for a phone that scans the pairing code on show. */
  scan?: () => void;
  /** The user of the first wallet approves this page before anyone asks. */
  approve?: () => void;
};

/** Each app has wallets of its own. */
export type AppId = Source | EdgeCaseId;

/** The browser of the sandbox: its wallets, and what the app has stored there. */
const sandbox = { ...demoWallets(), memory: new Map<string, string>() };

export const SETUPS: Record<AppId, () => Setup> = {
  yours() {
    const config = createConfig({
      chains: [mainnet, base, sepolia],
      connectors: [walletConnectWallet({ projectId: RELAY_PROJECT_ID })],
      transports: { [mainnet.id]: http(), [base.id]: http(), [sepolia.id]: http() },
      multiInjectedProviderDiscovery: true,
      ssr: true,
      storage: createStorage({ key: "cropskit-playground", storage: localStorage }),
    });
    return { config };
  },
  // A new app each time, which finds the wallet that the last one used, as after a reload.
  sandbox() {
    const { connectors, memory, scan, approve } = sandbox;
    return { config: sandboxConfig({ connectors, memory }), scan, approve };
  },
  locked: HOSTILE_APPS.locked,
  declined: HOSTILE_APPS.rejecting,
  "wrong-network": () => ({
    config: sandboxConfig({
      connectors: [wrongChainWallet({ isAuthorized: true, onSwitchChain: answerLater })],
    }),
  }),
};

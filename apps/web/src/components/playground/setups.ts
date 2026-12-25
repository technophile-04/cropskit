import { lockedWallet, rejectingWallet, wrongChainWallet } from "@cropskit/testing";
import { walletConnectWallet } from "@cropskit/walletconnect";
import { QueryClient } from "@tanstack/react-query";
import { type Config, type CreateConnectorFn, createConfig, createStorage, http } from "wagmi";
import { base, mainnet, sepolia } from "wagmi/chains";
import { demoChain } from "./demo-chain";
import { demoWallets } from "./demo-wallets";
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
  queryClient: QueryClient;
  /** Stands in for a phone that scans the pairing code on show. */
  scan?: () => void;
  /** The user of the first wallet approves this page before anyone asks. */
  approve?: () => void;
};

/** Each app has wallets of its own. */
export type AppId = Source | EdgeCaseId;

/** An app of its own inside this page, which never asks a network for anything. */
function sandboxWith(connectors: CreateConnectorFn[], memory = new Map<string, string>()): Setup {
  const chain = demoChain();
  const config = createConfig({
    chains: [mainnet, base, sepolia],
    connectors,
    transports: { [mainnet.id]: chain, [base.id]: chain, [sepolia.id]: chain },
    // It answers plain requests, not a multicall.
    batch: { multicall: false },
    // The visitor's extensions stay out of it.
    multiInjectedProviderDiscovery: false,
    ssr: true,
    storage: createStorage({
      storage: {
        getItem: (key) => memory.get(key) ?? null,
        setItem: (key, value) => void memory.set(key, value),
        removeItem: (key) => void memory.delete(key),
      },
    }),
  });
  return { config, queryClient: new QueryClient() };
}

/** The browser of the sandbox: its wallets, and what the app has stored there. */
const sandbox = { ...demoWallets(), memory: new Map<string, string>() };

/** Long enough to see that the wallet was asked. */
const ANSWER_MS = 900;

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
    return { config, queryClient: new QueryClient() };
  },
  // A new app each time, which finds the wallet that the last one used, as after a reload.
  sandbox() {
    const { connectors, memory, scan, approve } = sandbox;
    return { ...sandboxWith(connectors, memory), scan, approve };
  },
  locked: () => sandboxWith([lockedWallet()]),
  declined: () => sandboxWith([rejectingWallet({ connectDelayMs: ANSWER_MS })]),
  "wrong-network": () =>
    sandboxWith([
      wrongChainWallet({
        isAuthorized: true,
        onSwitchChain: () => new Promise((resolve) => setTimeout(resolve, ANSWER_MS)),
      }),
    ]),
};

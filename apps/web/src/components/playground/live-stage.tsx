import "@cropskit/ui/styles.css";
import "./themes.css";
import { ConnectButton } from "@cropskit/ui";
import { walletConnectWallet } from "@cropskit/walletconnect";
import { base as baseWallet, metaMask, rabby, rainbow } from "@cropskit/walletconnect/catalog";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, type RefObject, useCallback, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { type Config, createConfig, createStorage, http, noopStorage, WagmiProvider } from "wagmi";
import { base, mainnet, sepolia } from "wagmi/chains";
import { demoChain } from "./demo-chain";
import { demoWallets } from "./demo-wallets";
import { SendCard } from "./send-card";
import { WalletPanel } from "./wallet-panel";

export type Mode = "demo" | "real";

/**
 * Scaffold-ETH 2's WalletConnect project, which its apps share. For this site alone: an app needs
 * one of its own, and no `@cropskit/*` package may bring one along.
 */
const RELAY_PROJECT_ID = "3a8170812b534d0ff9d794f19a901d64";

const PHONE_WALLETS = [metaMask, rainbow, rabby, baseWallet];

type Setup = { config: Config; queryClient: QueryClient; scan?: () => void };

const SETUPS: Record<Mode, () => Setup> = {
  demo() {
    const { connectors, scan } = demoWallets();
    const chain = demoChain();
    const config = createConfig({
      chains: [mainnet, base, sepolia],
      connectors,
      transports: { [mainnet.id]: chain, [base.id]: chain, [sepolia.id]: chain },
      // It answers plain requests, not a multicall.
      batch: { multicall: false },
      // The visitor's extensions stay out of the demo.
      multiInjectedProviderDiscovery: false,
      ssr: true,
      // Not `null`: with `ssr` on, wagmi rehydrates its store and expects a storage to be there.
      storage: createStorage({ storage: noopStorage }),
    });
    return { config, scan, queryClient: new QueryClient() };
  },
  real() {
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
};

type Props = {
  mode: Mode;
  /** Inside the themed part of the page, so that dialogs get the theme too. */
  portal: RefObject<HTMLElement | null>;
};

/** A small app on the kit. Give it another `key` for each mode: a config cannot change its wallets. */
export default function LiveStage({ mode, portal }: Props): ReactNode {
  const [{ config, queryClient, scan }] = useState(SETUPS[mode]);
  const isDemo = mode === "demo";
  return (
    <WagmiProvider config={config} reconnectOnMount={false}>
      <QueryClientProvider client={queryClient}>
        <div className="pg-app">
          <header>
            <strong>Your app</strong>
            <ConnectButton
              showBalance
              resolveEns
              mobileWallets={isDemo ? undefined : PHONE_WALLETS}
              portalContainer={portal}
            />
          </header>
          <WalletPanel />
          <SendCard isDemo={isDemo} recipient={isDemo ? "vitalik.eth" : ""} />
        </div>
        {scan && <ScanButton portal={portal} onScan={scan} />}
      </QueryClientProvider>
    </WagmiProvider>
  );
}

/** The row of buttons below a pairing code, by the DOM contract of the kit. */
const EXITS = '[data-slot="connect-modal"][data-view="qr"] [data-slot="exits"]';

/** Stands in for a phone, next to any code that the demo shows. */
function ScanButton({
  portal,
  onScan,
}: {
  portal: Props["portal"];
  onScan: () => void;
}): ReactNode {
  // The stage holds both the panel and, in its portal, the dialog of the button.
  const stage = (): Element | null => portal.current?.parentElement ?? null;
  const exits = useSyncExternalStore(
    useCallback(
      (onChange) => {
        const root = portal.current?.parentElement;
        if (!root) return () => undefined;
        const observer = new MutationObserver(onChange);
        observer.observe(root, { subtree: true, childList: true, attributeFilter: ["data-view"] });
        return () => observer.disconnect();
      },
      [portal],
    ),
    // The dialog comes last in the page, and is in front.
    () => Array.from(stage()?.querySelectorAll(EXITS) ?? []).at(-1) ?? null,
    () => null,
  );
  return (
    exits &&
    createPortal(
      <button type="button" data-slot="demo-scan" data-primary="" onClick={onScan}>
        Simulate scan
      </button>,
      exits,
    )
  );
}

import {
  delayedDiscoveryWallet,
  eip5792Wallet,
  hungAuthorizedWallet,
  lockedWallet,
  mockWallet,
  rejectingWallet,
  wrongChainWallet,
} from "@cropskit/testing";
import type { EIP1193Provider } from "viem";
import { type Config, type CreateConnectorFn, createConfig, createStorage } from "wagmi";
import { base, mainnet } from "wagmi/chains";
import { demoChain } from "@/components/playground/demo-chain";
import { icon } from "@/components/playground/demo-wallets";
import type { ScenarioId } from "./scenarios";

/** The hands of the run. Each step waits until the page has what it needs. */
export type Pilot = {
  click: (selector: string) => Promise<void>;
  see: (selector: string, text?: string) => Promise<void>;
  sleep: (ms: number) => Promise<void>;
};

export type Setup = {
  config: Config;
  /** What a user would do. */
  play: (pilot: Pilot) => Promise<void>;
  dispose?: () => void;
};

const PANEL = '[data-slot="connect-panel"]';
const ACCOUNT = '[data-slot="account-panel"]';
const WALLET = `${PANEL} [data-slot="wallet-option"]`;

/** What the kit asks when a wallet is slow. */
export const STILL_WAITING = "Still waiting?";

/** Time for a visitor to read a screen before the next click. */
const READ_MS = 900;

type AppOptions = {
  connectors?: CreateConnectorFn[];
  /** The wallet that this browser used last, before the page loaded. */
  recent?: string;
  discovers?: boolean;
};

/** A fresh app with a storage of its own, so that no run learns from the one before. */
function appWith({ connectors = [], recent, discovers = false }: AppOptions): Config {
  const items = new Map<string, string>();
  const storage = createStorage({
    storage: {
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, value) => void items.set(key, value),
      removeItem: (key) => void items.delete(key),
    },
  });
  if (recent !== undefined) void storage.setItem("recentConnectorId", recent);
  const chain = demoChain();
  return createConfig({
    chains: [mainnet, base],
    connectors,
    transports: { [mainnet.id]: chain, [base.id]: chain },
    batch: { multicall: false },
    multiInjectedProviderDiscovery: discovers,
    ssr: true,
    storage,
  });
}

/**
 * Keeps the visitor's own extensions out of a run: nothing on the page hears of any wallet but
 * `known`. Call it before `createConfig`, which asks around at once.
 */
function hearOnly(known: EIP1193Provider): () => void {
  const onAnnounce = (event: Event): void => {
    const provider: unknown = event instanceof CustomEvent ? event.detail?.provider : undefined;
    if (provider !== known) event.stopImmediatePropagation();
  };
  window.addEventListener("eip6963:announceProvider", onAnnounce, { capture: true });
  return () =>
    window.removeEventListener("eip6963:announceProvider", onAnnounce, { capture: true });
}

/** Picks the only wallet, once a visitor could have read the list. */
async function choose({ see, sleep, click }: Pilot): Promise<void> {
  await see(WALLET);
  await sleep(READ_MS);
  await click(WALLET);
}

export const SETUPS: Record<ScenarioId, () => Setup> = {
  hung: () => ({
    config: appWith({ connectors: [hungAuthorizedWallet()], recent: "hung" }),
    play: choose,
  }),
  locked: () => ({
    config: appWith({ connectors: [lockedWallet()] }),
    async play(pilot) {
      const { click, see, sleep } = pilot;
      await choose(pilot);
      await see(`${PANEL} [data-slot="status"]`, STILL_WAITING);
      await sleep(1.5 * READ_MS);
      await click(`${PANEL} [data-slot="back"]`);
    },
  }),
  rejecting: () => ({
    config: appWith({ connectors: [rejectingWallet({ connectDelayMs: READ_MS })] }),
    async play(pilot) {
      const { click, see, sleep } = pilot;
      await choose(pilot);
      await see(`${PANEL} [data-slot="retry"]`);
      await sleep(1.5 * READ_MS);
      await click(`${PANEL} [data-slot="retry"]`);
      await see(`${PANEL} [data-slot="retry"]`);
    },
  }),
  wrongChain: () => ({
    config: appWith({
      connectors: [
        wrongChainWallet({
          connectDelayMs: READ_MS,
          onSwitchChain: () => new Promise((resolve) => setTimeout(resolve, READ_MS)),
        }),
      ],
    }),
    async play(pilot) {
      const { click, sleep, see } = pilot;
      await choose(pilot);
      await see('[data-slot="network-switcher"] [data-slot="switch"]');
      await sleep(2 * READ_MS);
      await click('[data-slot="network-switcher"] [data-slot="switch"]');
      await see('[data-slot="connect-button"][data-state="connected"]');
    },
  }),
  delayed() {
    const late = delayedDiscoveryWallet({
      announceAfterMs: 1_500,
      connectDelayMs: READ_MS,
      icon: icon("#3d33b8", "M16 6a10 10 0 1 0 .1 0M16 10v6l4 3"),
    });
    const stopFilter = hearOnly(late.provider);
    return {
      config: appWith({ discovers: true }),
      play: choose,
      dispose() {
        late.uninstall();
        stopFilter();
      },
    };
  },
  capabilities: () => ({
    config: appWith({ connectors: [eip5792Wallet({ connectDelayMs: READ_MS })] }),
    async play(pilot) {
      await choose(pilot);
      await pilot.see("[data-abilities]");
    },
  }),
  ghost: () => ({
    config: appWith({
      connectors: ["First", "Second", "Third"].map((name) =>
        mockWallet({ id: name, name: `${name} Wallet`, isAuthorized: true }),
      ),
      recent: "Second",
    }),
    async play({ click, see, sleep }) {
      await see(`${ACCOUNT} [data-slot="disconnect"]`);
      await sleep(2 * READ_MS);
      await click(`${ACCOUNT} [data-slot="disconnect"]`);
    },
  }),
};

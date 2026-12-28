import { wallet } from "@cropskit/core/config";
import {
  hungAuthorizedWallet,
  lockedWallet,
  mockWallet,
  type MockWalletOptions,
} from "@cropskit/testing";
import { walletConnectWallet } from "@cropskit/walletconnect";
import type { EIP1193Provider } from "viem";
import { type CreateConnectorFn, injected } from "wagmi";
import { base, polygon } from "wagmi/chains";
import type { ScenarioId } from "../scenarios.ts";
import { RELAY_PROJECT_ID } from "../relay-project.ts";
import { ATG } from "./chain.ts";
import { answersOf, DECLINED } from "./simulated-wallet.ts";

const icon = (color: string, path: string): string =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="${color}" d="M0 0h32v32H0z"/><path fill="#fff" d="${path}"/></svg>`,
  )}`;

const FERN: MockWalletOptions = {
  name: "Fern",
  answers: answersOf("Fern"),
  rdns: "example.fern",
  icon: icon("#1d7a55", "M16 5c6 4 8 9 8 13a8 8 0 0 1-7 8V15h-2v11a8 8 0 0 1-7-8c0-4 2-9 8-13z"),
};
const HARBOR: MockWalletOptions = {
  name: "Harbor",
  answers: answersOf("Harbor"),
  rdns: "example.harbor",
  icon: icon("#1f4fd1", "M15 6h2v13h8c-1 5-4 7-9 7s-8-2-9-7h8zM18 8l6 9h-6zM14 10v7H9z"),
};
const EMBER: MockWalletOptions = {
  name: "Ember",
  answers: answersOf("Ember"),
  rdns: "example.ember",
  icon: icon("#c2491d", "M17 5c1 5 7 7 7 13a8 8 0 0 1-16 0c0-3 2-5 3-7 1 2 2 3 3 3 1-3 1-6 3-9z"),
};
const ACCOUNT = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";

/** What wallets remember about this site when the page loads again. */
export type Memory = "approved" | "revoked" | undefined;

/** Says no the first time, and yes from then on. */
function declineOnce(): () => boolean {
  let hasDeclined = false;
  return () => {
    const declines = !hasDeclined;
    hasDeclined = true;
    return declines;
  };
}

function declinesConnection(): MockWalletOptions {
  const declines = declineOnce();
  return Object.defineProperty({ ...FERN, connectDelayMs: 600 }, "failOnConnect", {
    get: () => (declines() ? DECLINED : undefined),
  });
}

function declinesSwitch(): MockWalletOptions {
  const declines = declineOnce();
  return {
    ...FERN,
    isAuthorized: true,
    chainId: base.id,
    onSwitchChain: async () => {
      await new Promise((resolve) => setTimeout(resolve, 900));
      if (declines()) throw DECLINED;
    },
  };
}

/**
 * Keeps the extensions of this browser out of a simulation: nothing on the page hears an
 * announcement of any wallet but `known`. Call it first, because listeners run in the order they
 * came. Returns a function that stops it.
 */
function hearOnly(known: readonly EIP1193Provider[]): () => void {
  const onAnnounce = (event: Event): void => {
    const provider: unknown = event instanceof CustomEvent ? event.detail?.provider : undefined;
    if (!known.some((one) => one === provider)) event.stopImmediatePropagation();
  };
  window.addEventListener("eip6963:announceProvider", onAnnounce, { capture: true });
  return () =>
    window.removeEventListener("eip6963:announceProvider", onAnnounce, { capture: true });
}

/** Each wallet announces itself three times, and one is also where old apps look for a wallet. */
function duplicates(): Wallets {
  const simulated = [FERN, HARBOR].map((options) => mockWallet(options));
  const providers = simulated.map(({ provider }) => provider);
  const before = Object.getOwnPropertyDescriptor(window, "ethereum");
  const cleanUps = [hearOnly(providers)];
  for (const announced of simulated) {
    for (let i = 0; i < 3; i += 1) cleanUps.push(announced.announce());
    // Real extensions may have locked it, and then refuse without a word.
    Reflect.set(window, "ethereum", announced.provider);
  }
  return {
    connectors: [injected()],
    discovers: true,
    dispose() {
      for (const cleanUp of cleanUps) cleanUp();
      if (!providers.some((provider) => provider === Reflect.get(window, "ethereum"))) return;
      if (before) Object.defineProperty(window, "ethereum", before);
      else Reflect.deleteProperty(window, "ethereum");
    },
  };
}

export type Wallets = {
  connectors: CreateConnectorFn[];
  /** The wallet that this browser used last, before the page loaded. */
  recent?: string;
  /** Lets `wagmi` look for browser extensions. In a simulation it must not find real ones. */
  discovers?: boolean;
  /** Takes the simulated wallets off the page again. */
  dispose?: () => void;
};

/**
 * The user's own: their extensions, and their phone over WalletConnect's relay. `?projectId=` in the
 * address tries another project than the shared one.
 */
export const realWallets = (projectId = RELAY_PROJECT_ID): Wallets => ({
  connectors: [walletConnectWallet({ projectId })],
  discovers: true,
});

export function walletsFor(scenario: ScenarioId, memory: Memory): Wallets {
  const installed = (options: MockWalletOptions): CreateConnectorFn => {
    const simulated = mockWallet(options);
    if (memory === "revoked") simulated.emitAccountsChanged([]);
    if (memory === "approved") simulated.emitAccountsChanged(options.accounts ?? [ACCOUNT]);
    return wallet(simulated, { group: "installed" });
  };
  const others = [
    installed(HARBOR),
    walletConnectWallet({ projectId: "in-memory" }),
    wallet(
      mockWallet({
        id: "passkey",
        name: "Passkey",
        answers: answersOf("Passkey"),
        accounts: ["0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"],
      }),
      { group: "social" },
    ),
  ];
  const isAuthorized = true;
  switch (scenario) {
    case "empty":
      return { connectors: [] };
    case "pending":
    case "locked":
      return {
        connectors: [
          wallet(lockedWallet({ ...FERN, id: "locked" }), { group: "installed" }),
          ...others,
        ],
      };
    case "error":
    case "declined":
      return { connectors: [installed(declinesConnection()), ...others] };
    case "account":
    case "receive":
      return {
        connectors: [installed({ ...FERN, accounts: [ATG], isAuthorized }), ...others],
        recent: "example.fern",
      };
    case "unsupported":
      return {
        connectors: [installed({ ...FERN, chainId: polygon.id, isAuthorized }), ...others],
        recent: "example.fern",
      };
    case "network":
    case "switch":
      return { connectors: [installed(declinesSwitch()), ...others], recent: "example.fern" };
    case "three":
      return {
        connectors: [FERN, HARBOR, EMBER].map((each) => installed({ ...each, isAuthorized })),
        recent: "example.harbor",
      };
    case "hung":
      return {
        connectors: [
          wallet(hungAuthorizedWallet({ answers: answersOf("Hung Wallet") }), {
            group: "installed",
          }),
          ...others,
        ],
        recent: "hung",
      };
    case "duplicate":
      return duplicates();
    default:
      return { connectors: [installed(FERN), ...others] };
  }
}

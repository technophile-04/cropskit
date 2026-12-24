import type { Moment } from "./recorder";

export type Check = {
  label: string;
  /** Whether it has happened by now. */
  holds: (moments: readonly Moment[]) => boolean;
};

export type Scenario = {
  name: string;
  /** What to import from `@cropskit/testing`. */
  wallet: string;
  /** What the wallet does wrong. */
  problem: string;
  checks: readonly Check[];
};

const some =
  (holds: (moment: Moment) => boolean): Check["holds"] =>
  (moments) =>
    moments.some(holds);

/** Whether `later` came after `earlier`. */
const after =
  (earlier: (moment: Moment) => boolean, later: (moment: Moment) => boolean): Check["holds"] =>
  (moments) => {
    const start = moments.findIndex(earlier);
    return start >= 0 && moments.slice(start + 1).some(later);
  };

const isLoading = ({ button }: Moment): boolean => button === "loading";
const isConnected = ({ button }: Moment): boolean => button === "connected";
const isPicker = ({ view, wallets }: Moment): boolean => view === "picker" && wallets > 0;
const isPending = ({ view }: Moment): boolean => view === "pending";
const isUnsupported = ({ button }: Moment): boolean => button === "unsupported-chain";

export const SCENARIOS = {
  hung: {
    name: "Hung on reload",
    wallet: "hungAuthorizedWallet",
    problem:
      "The wallet you used last never says whether this site is still authorized. An app that waits for it never finishes loading.",
    checks: [
      { label: "Shows a placeholder while it asks", holds: some(isLoading) },
      {
        label: "Gives up after 3 seconds and lists the wallets",
        holds: after(isLoading, isPicker),
      },
      { label: "The same wallet can still connect", holds: after(isPicker, isConnected) },
    ],
  },
  locked: {
    name: "Locked",
    wallet: "lockedWallet",
    problem:
      "The extension is locked. Its unlock prompt opens behind another window, and nobody answers it.",
    checks: [
      { label: "Says that it is waiting", holds: some(isPending) },
      { label: "After 4 seconds, hints at the hidden prompt", holds: some((m) => m.isDelayed) },
      { label: "Back returns to the list", holds: after((m) => m.isDelayed, isPicker) },
    ],
  },
  rejecting: {
    name: "Declined",
    wallet: "rejectingWallet",
    problem: "The user says no, and the wallet answers with code 4001.",
    checks: [
      { label: "Asks once", holds: some(isPending) },
      { label: "Names the reason", holds: some((m) => m.error === "E_USER_REJECTED") },
      {
        label: "Try again asks the same wallet",
        holds: after((m) => m.error !== undefined, isPending),
      },
    ],
  },
  wrongChain: {
    name: "Wrong network",
    wallet: "wrongChainWallet",
    problem: "The wallet connects, but on a network that your app has never heard of.",
    checks: [
      { label: "Connects, and says the network is not supported", holds: some(isUnsupported) },
      { label: "Offers the right one", holds: some((m) => m.offersNetwork) },
      { label: "Switches without a new connection", holds: after(isUnsupported, isConnected) },
    ],
  },
  delayed: {
    name: "Late to announce",
    wallet: "delayedDiscoveryWallet",
    problem:
      "The extension announces itself over EIP-6963 a second and a half after the page loads.",
    checks: [
      { label: "Starts without any wallet", holds: some((m) => m.view === "empty") },
      {
        label: "Lists it as soon as it speaks up",
        holds: after((m) => m.view === "empty", isPicker),
      },
      { label: "Connects", holds: some(isConnected) },
    ],
  },
  capabilities: {
    name: "Mixed capabilities",
    wallet: "eip5792Wallet",
    problem:
      "The wallet reports what it can do in two places: under 0x0 for every chain, and under 0x1 for Ethereum alone.",
    checks: [
      { label: "Connects", holds: some(isConnected) },
      { label: "Ethereum gets both answers", holds: some((m) => m.abilities === "both") },
      { label: "Base does not get the one for Ethereum", holds: some((m) => m.isBaseApart) },
    ],
  },
  ghost: {
    name: "Ghost reconnect",
    wallet: "mockWallet",
    problem:
      "Three wallets still trust this site. Plain reconnect() opens all three, and each Disconnect uncovers the next one.",
    checks: [
      {
        label: "Restores only the last one used",
        holds: (moments) =>
          moments.some(isConnected) && moments.every(({ sessions }) => sessions <= 1),
      },
      {
        label: "One Disconnect ends it",
        holds: after(isConnected, (m) => m.button === "disconnected" && m.sessions === 0),
      },
      {
        label: "No other wallet takes over",
        holds: (moments) => {
          const last = moments.at(-1);
          return last?.isDone === true && last.button === "disconnected";
        },
      },
    ],
  },
} as const satisfies Record<string, Scenario>;

export type ScenarioId = keyof typeof SCENARIOS;

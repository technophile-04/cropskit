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
    name: "Hung authorization",
    wallet: "hungAuthorizedWallet",
    problem:
      "The last-used wallet never resolves whether this origin is still authorized. Without a deadline, passive restore hangs indefinitely.",
    checks: [
      { label: "Projects loading state during restore", holds: some(isLoading) },
      {
        label: "Times out after 3s and opens the wallet list",
        holds: after(isLoading, isPicker),
      },
      { label: "Still connects when selected explicitly", holds: after(isPicker, isConnected) },
    ],
  },
  locked: {
    name: "Locked extension",
    wallet: "lockedWallet",
    problem:
      "The extension is locked behind an unfocused unlock prompt and never responds to the connection request.",
    checks: [
      { label: "Enters pending wait state", holds: some(isPending) },
      { label: "Surfaces hidden-prompt hint after 4s", holds: some((m) => m.isDelayed) },
      {
        label: "Back returns cleanly to the wallet list",
        holds: after((m) => m.isDelayed, isPicker),
      },
    ],
  },
  rejecting: {
    name: "Rejected request",
    wallet: "rejectingWallet",
    problem:
      "The user declines the connection prompt and the provider rejects with EIP-1193 error 4001.",
    checks: [
      { label: "Submits a single connection request", holds: some(isPending) },
      {
        label: "Normalizes the error to E_USER_REJECTED",
        holds: some((m) => m.error === "E_USER_REJECTED"),
      },
      {
        label: "Retry targets the same wallet",
        holds: after((m) => m.error !== undefined, isPending),
      },
    ],
  },
  wrongChain: {
    name: "Unsupported chain",
    wallet: "wrongChainWallet",
    problem: "The wallet connects on a chain ID missing from your wagmi config.",
    checks: [
      { label: "Connects and flags unsupported-chain state", holds: some(isUnsupported) },
      { label: "Prompts to switch to a configured chain", holds: some((m) => m.offersNetwork) },
      { label: "Switches chain without reconnecting", holds: after(isUnsupported, isConnected) },
    ],
  },
  delayed: {
    name: "Delayed discovery",
    wallet: "delayedDiscoveryWallet",
    problem:
      "The extension dispatches its EIP-6963 announcement 1.5 seconds after initial page load.",
    checks: [
      { label: "Renders empty state before announcement", holds: some((m) => m.view === "empty") },
      {
        label: "Adds the wallet as soon as it announces",
        holds: after((m) => m.view === "empty", isPicker),
      },
      { label: "Completes connection", holds: some(isConnected) },
    ],
  },
  capabilities: {
    name: "Scoped capabilities",
    wallet: "eip5792Wallet",
    problem:
      "The wallet splits EIP-5792 capabilities across 0x0 (global) and 0x1 (Ethereum mainnet only).",
    checks: [
      { label: "Connects", holds: some(isConnected) },
      {
        label: "Merges global and mainnet capabilities on Ethereum",
        holds: some((m) => m.abilities === "both"),
      },
      { label: "Isolates mainnet-only capabilities from Base", holds: some((m) => m.isBaseApart) },
    ],
  },
  ghost: {
    name: "Ghost reconnect",
    wallet: "mockWallet",
    problem:
      "Three extensions still authorize this origin. Unbounded reconnect() restores all three, so each disconnect reveals another session.",
    checks: [
      {
        label: "Restores only the last-used session",
        holds: (moments) =>
          moments.some(isConnected) && moments.every(({ sessions }) => sessions <= 1),
      },
      {
        label: "Single Disconnect clears active sessions",
        holds: after(isConnected, (m) => m.button === "disconnected" && m.sessions === 0),
      },
      {
        label: "Prevents fallback to another wallet",
        holds: (moments) => {
          const last = moments.at(-1);
          return last?.isDone === true && last.button === "disconnected";
        },
      },
    ],
  },
} as const satisfies Record<string, Scenario>;

export type ScenarioId = keyof typeof SCENARIOS;

export const isScenarioId = (value: unknown): value is ScenarioId =>
  typeof value === "string" && Object.hasOwn(SCENARIOS, value);

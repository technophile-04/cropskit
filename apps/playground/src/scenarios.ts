/** What the demo app starts with. `clicks` are slots of the DOM contract to click, in order. */
type Start = { clicks: readonly string[] };
type View = Start & { label: string };
/** An ordinary bad day, which is nobody's bug. */
type Day = Start & { title: string; watch: string };
/** A public report about another kit. */
export type Issue = {
  repo: "rainbow-me/rainbowkit" | "reown-com/appkit" | "family/connectkit";
  id: number;
};
type Break = Day & {
  /** What goes wrong elsewhere, in the words of someone it happened to. */
  elsewhere: string;
  /** Where others reported just that. None where no kit is to blame. */
  issues: readonly Issue[];
  /** What the button does that starts it. */
  run: string;
};

const rainbowkit = (id: number): Issue => ({ repo: "rainbow-me/rainbowkit", id });
const appkit = (id: number): Issue => ({ repo: "reown-com/appkit", id });
const connectkit = (id: number): Issue => ({ repo: "family/connectkit", id });

const define = <Id extends string, Value>(starts: Record<Id, Value>): Record<Id, Value> => starts;

const button = "connect-button";

/** Failures that people reported about other kits. */
export const BREAKS = define<"three" | "hung" | "duplicate" | "locked" | "switch" | "qr", Break>({
  three: {
    title: "Three wallets, one Disconnect",
    elsewhere: "After a reload, more than one wallet comes back, and Disconnect does not end it.",
    issues: [rainbowkit(2128), rainbowkit(2401), appkit(5748)],
    run: "Reload with three wallets",
    watch: "Only the wallet you used last comes back. One Disconnect and you’re out.",
    clicks: [button],
  },
  hung: {
    title: "A wallet that never answers",
    elsewhere: "Two browser wallets at once can keep the whole page from loading.",
    issues: [rainbowkit(2247)],
    run: "Freeze the wallet",
    watch: "The Connect button is back after a few seconds, without a reload.",
    clicks: [],
  },
  duplicate: {
    title: "The same wallet, listed twice",
    elsewhere: "A wallet that the app lists and the browser also has gets two rows.",
    issues: [connectkit(430), appkit(4430)],
    run: "Announce everything three times",
    watch: "Two wallets, six announcements, two rows.",
    clicks: [button],
  },
  locked: {
    title: "A prompt that nobody answers",
    elsewhere: "A sign-in that gets no answer can hang for the rest of the visit.",
    issues: [appkit(5868), appkit(5850)],
    run: "Lock the wallet",
    watch: "After four seconds it tells you where to look. Back and Close work the whole time.",
    clicks: [button, "wallet-option"],
  },
  switch: {
    title: "Wrong network, half-filled form",
    elsewhere: "Hand-rolled & AI-built buttons often unmount forms on wrong network.",
    issues: [],
    run: "Break the switch",
    watch: "Type an amount, then try again. The amount is still there.",
    clicks: ["switch"],
  },
  qr: {
    title: "Pair a phone",
    elsewhere:
      "On a phone, tapping a wallet can end at “address is invalid”, or at nothing at all.",
    issues: [rainbowkit(1336), rainbowkit(2574)],
    run: "Show a pairing code",
    watch: "Let the simulated phone scan it. On a real phone the links are ready before you tap.",
    clicks: [button, "pairing-option"],
  },
});

export const DAYS = define<"declined" | "empty" | "unsupported", Day>({
  declined: {
    title: "Someone clicks Reject",
    watch: "It says so plainly. Try again asks the wallet afresh.",
    clicks: [button, "wallet-option"],
  },
  empty: {
    title: "No wallet installed",
    watch: "A next step, not a dead end.",
    clicks: [button],
  },
  unsupported: {
    title: "A network the app doesn’t have",
    watch: "The wallet is on Polygon. One click gets it to Ethereum.",
    clicks: [],
  },
});

/** Shortcuts to every other view, for us and for screenshots. They show at `/?lab`. */
export const VIEWS = define<
  "form" | "connect" | "pending" | "error" | "account" | "receive" | "network",
  View
>({
  form: { label: "Form", clicks: [] },
  connect: { label: "Connect", clicks: [button] },
  pending: { label: "Pending", clicks: [button, "wallet-option"] },
  error: { label: "Error", clicks: [button, "wallet-option"] },
  account: { label: "Account", clicks: [button] },
  receive: { label: "Receive", clicks: [button, "receive"] },
  network: { label: "Network", clicks: [] },
});

export type ScenarioId = keyof typeof VIEWS | keyof typeof BREAKS | keyof typeof DAYS;
export const SCENARIOS: Record<ScenarioId, Start> = { ...VIEWS, ...BREAKS, ...DAYS };

export const isScenario = (id: string | null): id is ScenarioId => id !== null && id in SCENARIOS;

/** What the demo app tells the page around it, after every change. */
export type Report = {
  /** Requests that left the page before the user first clicked. */
  before: number;
  /** Requests since then. `undefined` until there was a click. */
  since: number | undefined;
  /** The page loaded with a wallet that the user connected earlier. */
  isReturning: boolean;
  sessions: number;
  state: string;
  view: string;
};

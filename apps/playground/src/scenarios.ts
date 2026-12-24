/** What the demo app starts with. `clicks` are slots of the DOM contract to click, in order. */
type Scenario = { label: string; clicks: readonly string[]; note: string };

const define = <Id extends string>(scenarios: Record<Id, Scenario>): Record<Id, Scenario> =>
  scenarios;

const button = "connect-button";

/** Shortcuts to every view. */
export const VIEWS = define({
  form: { label: "Form", clicks: [], note: "Connect a simulated wallet, or pick a view above." },
  connect: { label: "Connect", clicks: [button], note: "Two clicks from here to connected." },
  pending: {
    label: "Pending",
    clicks: [button, "wallet-option"],
    note: "The wallet is locked and never answers. After four seconds the dialog suggests why.",
  },
  error: {
    label: "Error",
    clicks: [button, "wallet-option"],
    note: "The user declined. Trying again works.",
  },
  qr: {
    label: "Pair QR",
    clicks: [button, "pairing-option"],
    note: "A real WalletConnect code from an in-memory relay. The phone below can scan it.",
  },
  account: {
    label: "Account",
    clicks: [button],
    note: "atg.eth, whose avatar comes from its ENS record on a simulated chain.",
  },
  receive: {
    label: "Receive",
    clicks: [button, "receive"],
    note: "A code with the address alone, which any phone wallet can scan. It never expires.",
  },
  network: {
    label: "Network",
    clicks: [],
    note: "The wallet is on Base and the form needs Ethereum. Edit the draft, then switch.",
  },
  empty: { label: "Empty", clicks: [button], note: "No wallet at all, and still a way forward." },
});

/** Wallet behavior that breaks other kits. */
export const BUGS = define({
  three: {
    label: "Restore three wallets",
    clicks: [button],
    note: "Three wallets approved this site, and one was used last. Only that one comes back, and one Disconnect ends it all.",
  },
  hung: {
    label: "Hang authorization",
    clicks: [],
    note: "The last-used wallet never says whether it knows this site. The placeholder gives up in time.",
  },
  duplicate: {
    label: "Duplicate discovery",
    clicks: [button],
    note: "Two wallets announce themselves three times each, and one also sits in window.ethereum. Two rows.",
  },
  locked: {
    label: "Lock wallet",
    clicks: [button, "wallet-option"],
    note: "The unlock prompt stays open. Go back or close the dialog at any time.",
  },
  declined: {
    label: "Decline connection",
    clicks: [button, "wallet-option"],
    note: "Declined once. Try again asks the wallet afresh.",
  },
  unsupported: {
    label: "Unsupported network",
    clicks: [],
    note: "The wallet is on Polygon, which this app does not have. One click gets it to Ethereum.",
  },
  switch: {
    label: "Fail network switch",
    clicks: ["switch"],
    note: "The first switch is declined and the second works. The draft survives both.",
  },
});

export type ScenarioId = keyof typeof VIEWS | keyof typeof BUGS;
export const SCENARIOS: Record<ScenarioId, Scenario> = { ...VIEWS, ...BUGS };

export const isScenario = (id: string | null): id is ScenarioId => id !== null && id in SCENARIOS;

/** What the demo app tells the lab, after every change. */
export type Report = {
  /** Requests that left the page before the user first clicked. */
  requests: number;
  sessions: number;
  state: string;
  view: string;
};

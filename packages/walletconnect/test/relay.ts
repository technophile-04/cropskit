/**
 * An in-memory stand-in for the WalletConnect relay, so that tests run the real SDK on both ends,
 * with its real encryption, and never touch the network. Import this before the SDK loads: the SDK
 * keeps the `WebSocket` it finds then.
 */

type Json = Record<string, unknown>;
type Letter = { topic: string; message: string; tag: number; publishedAt: number };

/** How the relay treats clients. `"refuses"` closes with the given reason, as the real one does. */
export type RelayMode =
  | { status: "up" }
  | { status: "down" }
  | { status: "refuses"; reason: string };

let mode: RelayMode = { status: "up" };
let sockets: RelaySocket[] = [];
let mailbox: Letter[] = [];
let connections: string[] = [];

export const relay = {
  /** Changes how the relay treats the next connections. */
  set(next: RelayMode): void {
    mode = next;
  },
  /** Every URL that a client opened a socket to. */
  connections: (): readonly string[] => connections,
};

const text = (value: unknown): string => {
  if (typeof value !== "string") throw new Error("The relay expected a string.");
  return value;
};

function deliver(letter: Letter, from: RelaySocket): void {
  mailbox.push(letter);
  for (const socket of sockets) if (socket !== from) socket.receive(letter);
}

/** Answers one JSON-RPC request the way the relay does. */
function answer(socket: RelaySocket, method: string, params: Json): unknown {
  const post = (topic: unknown, message: unknown, tag: unknown): void =>
    deliver(
      { topic: text(topic), message: text(message), tag: Number(tag), publishedAt: Date.now() },
      socket,
    );
  const subscribe = (topic: string): string => {
    socket.topics.add(topic);
    // Messages wait in a mailbox for clients that subscribe later.
    for (const letter of mailbox) if (letter.topic === topic) socket.receive(letter);
    return `sub-${topic}`;
  };
  switch (method) {
    case "irn_subscribe":
      return subscribe(text(params["topic"]));
    case "irn_batchSubscribe":
      return Array.isArray(params["topics"])
        ? params["topics"].map((topic) => subscribe(text(topic)))
        : [];
    case "irn_unsubscribe":
      return socket.topics.delete(text(params["topic"]));
    case "irn_batchFetchMessages":
      return { messages: [], hasMore: false };
    case "irn_publish":
      post(params["topic"], params["message"], params["tag"]);
      return true;
    case "wc_proposeSession":
      socket.topics.add(text(params["pairingTopic"]));
      post(params["pairingTopic"], params["sessionProposal"], 1100);
      return true;
    case "wc_approveSession":
      socket.topics.add(text(params["sessionTopic"]));
      post(params["pairingTopic"], params["sessionProposalResponse"], 1101);
      post(params["sessionTopic"], params["sessionSettlementRequest"], 1102);
      return true;
    default:
      throw new Error(`The test relay does not know ${method}.`);
  }
}

/** The parts of the browser's `WebSocket` that the SDK uses. */
class RelaySocket {
  readyState = 0;
  readonly topics: Set<string> = new Set();
  onopen: (() => void) | null = null;
  onerror: ((event: { error: Error }) => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  #sent = 0;

  constructor(url: string) {
    connections.push(url);
    const current = mode;
    setTimeout(() => {
      if (current.status === "down") {
        this.readyState = 3;
        this.onerror?.({ error: new Error("connect ECONNREFUSED") });
        return;
      }
      this.readyState = 1;
      sockets.push(this);
      this.onopen?.();
      if (current.status === "refuses") setTimeout(() => this.#shut(3000, current.reason));
    });
  }

  send(data: string): void {
    const message: { id: number; method?: string; params?: Json } = JSON.parse(data);
    const { id, method, params = {} } = message;
    if (method === undefined || this.readyState !== 1 || mode.status !== "up") return;
    const result = answer(this, method, params);
    setTimeout(() => this.onmessage?.({ data: JSON.stringify({ id, jsonrpc: "2.0", result }) }));
  }

  close(): void {
    this.#shut(1000, "");
  }

  receive(letter: Letter): void {
    if (!this.topics.has(letter.topic) || this.readyState !== 1) return;
    const params = { id: `sub-${letter.topic}`, data: letter };
    this.#sent += 1;
    const id = Date.now() * 1000 + this.#sent;
    const data = JSON.stringify({ id, jsonrpc: "2.0", method: "irn_subscription", params });
    setTimeout(() => this.onmessage?.({ data }), 1);
  }

  #shut(code: number, reason: string): void {
    this.readyState = 3;
    sockets = sockets.filter((socket) => socket !== this);
    this.onclose?.({ code, reason });
  }
}

Object.assign(globalThis, { WebSocket: RelaySocket });

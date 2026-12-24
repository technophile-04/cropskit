import { type Connector, createConfig } from "@wagmi/core";
import { type ConnectAttempt, type ConnectEvent, CropsKitError, transition } from "@cropskit/core";
import { mockWallet } from "@cropskit/testing";
import * as fc from "fast-check";
import { http } from "viem";
import { mainnet } from "viem/chains";
import { describe, expect, test } from "vite-plus/test";

const [X, Y] = createConfig({
  chains: [mainnet],
  transports: { [mainnet.id]: http() },
  connectors: [mockWallet({ id: "x" }), mockWallet({ id: "y" })],
  storage: null,
}).connectors as readonly [Connector, Connector];
const declined = new CropsKitError("E_USER_REJECTED");

const idle: ConnectAttempt = { status: "idle" };
const run = (...events: ConnectEvent[]) => events.reduce(transition, idle);
const start: ConnectEvent = { type: "start", attemptId: "1", connector: X };
const failed: ConnectEvent = { type: "failed", attemptId: "1", error: declined };

describe("a Connection Attempt", () => {
  test("is pending from the moment it starts", () => {
    expect(run(start)).toEqual({ status: "pending", attemptId: "1", connector: X, delayed: false });
  });

  test("shows the pairing URI, and a fresh one when the first expires", () => {
    const first = run(start, { type: "uri", attemptId: "1", uri: "wc:one" });
    expect(first).toMatchObject({ status: "pending", uri: "wc:one" });
    expect(transition(first, { type: "uri", attemptId: "1", uri: "wc:two" })).toMatchObject({
      uri: "wc:two",
    });
  });

  test("is marked delayed without losing its URI", () => {
    const state = run(
      start,
      { type: "uri", attemptId: "1", uri: "wc:one" },
      { type: "delayed", attemptId: "1" },
    );
    expect(state).toMatchObject({ status: "pending", uri: "wc:one", delayed: true });
  });

  test("returns to idle once connected, because wagmi holds the connection", () => {
    expect(run(start, { type: "succeeded", attemptId: "1" })).toEqual({ status: "idle" });
  });

  test("keeps the wallet and the reason when it fails", () => {
    expect(run(start, failed)).toEqual({
      status: "failed",
      attemptId: "1",
      connector: X,
      error: declined,
    });
  });

  test("returns to idle when cancelled, and ignores the wallet's late answer", () => {
    expect(run(start, { type: "cancel" })).toEqual({ status: "idle" });
    expect(run(start, { type: "cancel" }, failed)).toEqual({ status: "idle" });
  });

  test("ignores the previous wallet's answer after switching wallets", () => {
    const switched = run(start, { type: "start", attemptId: "2", connector: Y });
    for (const stale of [failed, { type: "succeeded", attemptId: "1" }] as const)
      expect(transition(switched, stale)).toBe(switched);
  });

  test("retries the same wallet afresh, whether it failed or is only slow", () => {
    const fresh = { status: "pending", attemptId: "2", connector: X, delayed: false };
    const retry: ConnectEvent = { type: "retry", attemptId: "2" };
    expect(run(start, failed, retry)).toEqual(fresh);
    expect(run(start, { type: "delayed", attemptId: "1" }, retry)).toEqual(fresh);
  });

  test("has nothing to retry when idle", () => {
    expect(run({ type: "retry", attemptId: "1" })).toEqual({ status: "idle" });
  });

  test("clears a failure on reset, but does not cancel a pending attempt", () => {
    expect(run(start, failed, { type: "reset" })).toEqual({ status: "idle" });
    expect(run(start, { type: "reset" })).toMatchObject({ status: "pending" });
  });
});

/** The attempt an event reports on, or undefined for the user's own actions. */
const reportedBy = (event: ConnectEvent) =>
  event.type === "uri" ||
  event.type === "delayed" ||
  event.type === "succeeded" ||
  event.type === "failed"
    ? event.attemptId
    : undefined;

const keyOf = (state: ConnectAttempt) =>
  JSON.stringify(state, (key, value) => (key === "connector" ? value.id : value));

describe("every reachable state", () => {
  const ids = ["1", "2", "3"];
  const events: ConnectEvent[] = [
    { type: "cancel" },
    { type: "reset" },
    ...ids.flatMap((attemptId): ConnectEvent[] => [
      { type: "start", attemptId, connector: X },
      { type: "start", attemptId, connector: Y },
      { type: "retry", attemptId },
      { type: "uri", attemptId, uri: "wc:one" },
      { type: "delayed", attemptId },
      { type: "succeeded", attemptId },
      { type: "failed", attemptId, error: declined },
    ]),
  ];
  /** Breadth-first walk of the whole machine, applying every event to every state. */
  function explore() {
    const states = new Map<string, ConnectAttempt>([[keyOf(idle), Object.freeze(idle)]]);
    const edges: { from: ConnectAttempt; event: ConnectEvent; to: ConnectAttempt }[] = [];
    // A Map iterates over entries added during the loop, which makes it the queue.
    for (const from of states.values())
      for (const event of events) {
        const to = transition(from, event);
        edges.push({ from, event, to });
        if (!states.has(keyOf(to))) states.set(keyOf(to), Object.freeze(to));
      }
    return { states: [...states.values()], edges };
  }
  const { states, edges } = explore();

  test("is one of the 31 the contract allows", () => {
    // 1 idle, plus 3 ids × 2 wallets × (4 pending: URI or not, delayed or not; and 1 failed).
    expect(states).toHaveLength(31);
  });

  test("ignores reports from any attempt but the current one", () => {
    const stale = edges.filter(({ from, event }) => {
      const id = reportedBy(event);
      return id !== undefined && (from.status === "idle" || from.attemptId !== id);
    });
    expect(stale.length).toBeGreaterThan(0);
    expect(stale.filter(({ from, to }) => from !== to)).toEqual([]);
  });

  test("accepts no more reports once the attempt has failed", () => {
    const late = edges.filter(({ from, event }) => from.status === "failed" && reportedBy(event));
    expect(late.length).toBeGreaterThan(0);
    expect(late.filter(({ from, to }) => from !== to)).toEqual([]);
  });

  test("returns the same object when nothing changed, so React can skip a render", () => {
    expect(edges.filter(({ from, to }) => from !== to && keyOf(from) === keyOf(to))).toEqual([]);
  });

  test("changes wallet only when a new attempt starts", () => {
    const changed = edges.filter(
      ({ from, to }) =>
        from.status !== "idle" && to.status !== "idle" && from.connector !== to.connector,
    );
    expect(new Set(changed.map(({ event }) => event.type))).toEqual(new Set(["start"]));
  });

  test("has a one-step way back to idle", () => {
    const stuck = states.filter(
      (state) =>
        state.status !== "idle" &&
        !edges.some(
          ({ from, event, to }) =>
            from === state &&
            to.status === "idle" &&
            (event.type === "cancel" || event.type === "reset"),
        ),
    );
    expect(stuck).toEqual([]);
  });
});

// On failure fast-check prints the shrunk events with the `seed` and `path` that replay them.
describe("any order of events", () => {
  /** Real callers never reuse an attempt id, so each start and retry gets the next number. */
  const history = fc
    .array(
      fc.record({
        type: fc.constantFrom<ConnectEvent["type"][]>(
          "start",
          "retry",
          "uri",
          "delayed",
          "succeeded",
          "failed",
          "cancel",
          "reset",
        ),
        connector: fc.constantFrom(X, Y),
        uri: fc.constantFrom("wc:one", "wc:two"),
        /** How many attempts ago the report comes from: 0 is the newest. */
        age: fc.nat({ max: 3 }),
      }),
      { maxLength: 40 },
    )
    .map((steps) => {
      let newest = 0;
      return steps.map(({ type, connector, uri, age }): ConnectEvent => {
        if (type === "start" || type === "retry") newest += 1;
        const attemptId = String(type === "start" || type === "retry" ? newest : newest - age);
        switch (type) {
          case "start":
            return { type, attemptId, connector };
          case "uri":
            return { type, attemptId, uri };
          case "failed":
            return { type, attemptId, error: declined };
          case "cancel":
          case "reset":
            return { type };
          default:
            return { type, attemptId };
        }
      });
    });

  test("ends the same as if late reports had never arrived", async () => {
    await fc.assert(
      fc.property(history, (events) => {
        let newest = "0";
        const timely = events.filter((event) => {
          if (event.type === "start" || event.type === "retry") newest = event.attemptId;
          const id = reportedBy(event);
          return id === undefined || id === newest;
        });
        expect(run(...events)).toEqual(run(...timely));
      }),
    );
  });

  test("never leaves the user stuck", async () => {
    await fc.assert(
      fc.property(history, (events) => {
        expect(run(...events, { type: "cancel" }, { type: "reset" })).toEqual(idle);
      }),
    );
  });
});

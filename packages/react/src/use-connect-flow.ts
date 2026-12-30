import {
  type ConnectAttempt,
  type ConnectEvent,
  CropsKitError,
  normalizeError,
  transition,
} from "@cropskit/core";
import { useMemo, useSyncExternalStore } from "react";
import { type Config, type Connector, useConfig } from "wagmi";
import { connect } from "wagmi/actions";
import { type OnError, useReport } from "./use-report.ts";

export type ConnectFlowOptions = {
  /** When to mark an attempt as `delayed`. Defaults to 4 seconds. */
  delayedMs?: number | undefined;
  /** When to give up on the wallet. Defaults to 5 minutes, as long as a pairing code lasts. */
  timeoutMs?: number | undefined;
  /**
   * Called once for each attempt that fails, with the error of the `failed` attempt. One that is
   * cancelled or replaced did not fail. It may be a new function on every render, and an error that it
   * throws is only logged.
   */
  onError?: OnError | undefined;
};

export type ConnectFlow = {
  attempt: ConnectAttempt;
  /** Asks this wallet, instead of any other. Does nothing if it is being asked, or is connected. */
  connect: (connector: Connector) => void;
  /** Stops waiting for the wallet. */
  cancel: () => void;
  /** Asks the same wallet again, after a failure or while it is slow. */
  retry: () => void;
  /** Dismisses a failure. */
  reset: () => void;
};

export type Answer = Awaited<ReturnType<Connector["connect"]>>;
type FlowOptions = Omit<ConnectFlowOptions, "onError"> & {
  /** Asks the wallet to connect, in place of a plain `connect`. */
  askWallet?: (connector: Connector) => Promise<Answer>;
};

const IDLE: ConnectAttempt = { status: "idle" };

/**
 * Has `wagmi` connect a wallet that already said yes, without asking it a second time. Goes away
 * once `connect` takes an answer that we already have, or `wagmi` has a public way to add one.
 */
function admit(config: Config, connector: Connector, answer: Answer): Promise<unknown> {
  const ask = connector.connect;
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- generic over `withCapabilities`, which nobody passes.
  connector.connect = (async () => answer) as typeof ask;
  try {
    // Calls `connector.connect` before its first `await`, so nobody else sees the stand-in.
    return connect(config, { connector });
  } finally {
    connector.connect = ask;
  }
}

/** The Connection Attempts of one caller. */
export function createFlow(
  config: Config,
  report?: OnError,
): {
  read: () => ConnectAttempt;
  subscribe: (listener: () => void) => () => void;
  connect: (connector: Connector, options: FlowOptions) => void;
  retry: (options: FlowOptions) => void;
  cancel: () => void;
  reset: () => void;
} {
  // oxlint-disable-next-line no-underscore-dangle, typescript/unbound-method -- `wagmi` only exposes the handler here, and `off` needs the very same function.
  const { connect: connectFromWallet } = config._internal.events;
  const listeners = new Set<() => void>();
  /** The wallets that still owe us an answer, once for each time we asked. */
  const asked: Connector[] = [];
  let attempt = IDLE;
  let attempts = 0;
  let timers: ReturnType<typeof setTimeout>[] = [];

  const stopTimers = (): void => {
    for (const timer of timers) clearTimeout(timer);
  };
  const dispatch = (event: ConnectEvent): void => {
    const next = transition(attempt, event);
    if (next === attempt) return;
    attempt = next;
    if (next.status !== "pending") {
      stopTimers();
      if (config.state.status === "connecting")
        config.setState((state) => ({
          ...state,
          status: state.current === null ? "disconnected" : "connected",
        }));
    }
    for (const listener of listeners) listener();
    // Another caller asked the same wallet for a code, so this attempt was replaced and did not fail.
    if (next.status === "failed" && next.error.code !== "E_PAIRING_CANCELLED") report?.(next.error);
  };

  const isConnected = ({ uid }: Connector): boolean => config.state.connections.has(uid);
  /** Whether the user is still after this wallet, even if we already reported a failure. */
  const isWanted = (connector: Connector): boolean =>
    attempt.status !== "idle" && attempt.connector === connector;

  const ask = async (
    attemptId: string,
    connector: Connector,
    askWallet: NonNullable<FlowOptions["askWallet"]>,
  ): Promise<void> => {
    const { emitter } = connector;
    const onMessage = ({ type, data }: { type: string; data?: unknown }): void => {
      if (type === "display_uri" && typeof data === "string")
        dispatch({ type: "uri", attemptId, uri: data });
    };
    emitter.on("message", onMessage);
    // Extensions also announce an approval as an event, which `wagmi` would act on whether or not
    // the user still wants this wallet.
    emitter.off("connect", connectFromWallet);
    asked.push(connector);
    try {
      const answer = await askWallet(connector);
      if (isWanted(connector)) {
        await admit(config, connector, answer);
        if (attempt.status === "pending")
          dispatch({ type: "succeeded", attemptId: attempt.attemptId });
        else dispatch({ type: "reset" });
      } else if (!isConnected(connector)) await connector.disconnect();
    } catch (error) {
      dispatch({ type: "failed", attemptId, error: normalizeError(error) });
    } finally {
      asked.splice(asked.indexOf(connector), 1);
      emitter.off("message", onMessage);
      if (!isConnected(connector) && !asked.includes(connector))
        emitter.on("connect", connectFromWallet);
    }
  };

  const begin = (
    event: { type: "start"; connector: Connector } | { type: "retry" },
    {
      delayedMs = 4_000,
      timeoutMs = 5 * 60_000,
      askWallet = (connector) => connector.connect({}),
    }: FlowOptions,
  ): void => {
    attempts += 1;
    const attemptId = String(attempts);
    dispatch({ ...event, attemptId });
    if (attempt.status !== "pending" || attempt.attemptId !== attemptId) return;

    stopTimers();
    timers = [
      setTimeout(() => dispatch({ type: "delayed", attemptId }), delayedMs),
      setTimeout(() => {
        const error = new CropsKitError("E_CONNECT_TIMEOUT");
        dispatch({ type: "failed", attemptId, error });
      }, timeoutMs),
    ];
    // As `wagmi` does, so that its hooks know and a session being restored makes way.
    config.setState((state) => ({ ...state, status: "connecting" }));
    void ask(attemptId, attempt.connector, askWallet);
  };

  return {
    read: () => attempt,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    connect: (connector, options) => {
      const isAsking = attempt.status === "pending" && attempt.connector === connector;
      if (isAsking || connector.uid === config.state.current) return;
      begin({ type: "start", connector }, options);
    },
    retry: (options) => begin({ type: "retry" }, options),
    cancel: () => dispatch({ type: "cancel" }),
    reset: () => dispatch({ type: "reset" }),
  };
}

/** `useConnectFlow`, with a way to `read` the attempt as it is now and not as it was rendered. */
export function useFlow({ delayedMs, timeoutMs, onError }: ConnectFlowOptions = {}): ConnectFlow & {
  read: () => ConnectAttempt;
} {
  const config = useConfig();
  const report = useReport(config, onError);
  const flow = useMemo(() => createFlow(config, report), [config, report]);
  const attempt = useSyncExternalStore(flow.subscribe, flow.read, () => IDLE);
  const actions = useMemo(() => {
    const options = { delayedMs, timeoutMs };
    return {
      connect: (connector: Connector) => flow.connect(connector, options),
      retry: () => flow.retry(options),
      cancel: flow.cancel,
      reset: flow.reset,
      read: flow.read,
    };
  }, [flow, delayedMs, timeoutMs]);
  return { attempt, ...actions };
}

/**
 * Connects a wallet and tracks the Connection Attempt: a hint when the wallet is slow, a deadline,
 * the pairing URI to show, and why it failed. Each call to the hook tracks an attempt of its own.
 *
 * An approval that comes after the user cancelled or chose another wallet is turned down.
 */
export function useConnectFlow(options?: ConnectFlowOptions): ConnectFlow {
  const { attempt, connect: start, cancel, retry, reset } = useFlow(options);
  return { attempt, connect: start, cancel, retry, reset };
}

import type { Connector } from "@wagmi/core";
import type { CropsKitError } from "./errors.ts";

/** Connection Attempt: the user's current try at connecting a wallet. */
export type ConnectAttempt =
  | { status: "idle" }
  | {
      status: "pending";
      attemptId: string;
      connector: Connector;
      /** Pairing URI to show as a QR code or deep link, once there is one. */
      uri?: string;
      /** The wallet is taking long enough that the user needs a hint. */
      delayed: boolean;
    }
  | { status: "failed"; attemptId: string; connector: Connector; error: CropsKitError };

/**
 * What can happen to an attempt. The user's actions come first, then reports from the wallet, which
 * carry the id of the attempt they belong to. Give every `start` and `retry` an id never used before.
 */
export type ConnectEvent =
  | { type: "start"; attemptId: string; connector: Connector }
  /** Tries the same wallet again, after a failure or while it is slow. */
  | { type: "retry"; attemptId: string }
  /** Abandons a pending attempt. */
  | { type: "cancel" }
  /** Dismisses a failure. */
  | { type: "reset" }
  | { type: "uri"; attemptId: string; uri: string }
  | { type: "delayed"; attemptId: string }
  | { type: "succeeded"; attemptId: string }
  | { type: "failed"; attemptId: string; error: CropsKitError };

/**
 * Moves an attempt forward. Pure, and returns the same object when nothing changed.
 *
 * Reports from an attempt that was cancelled, retried or replaced are ignored, so a slow wallet can
 * never overwrite what the user did next.
 */
export function transition(state: ConnectAttempt, event: ConnectEvent): ConnectAttempt {
  const isCurrent =
    state.status !== "idle" && "attemptId" in event && event.attemptId === state.attemptId;

  if (event.type === "start" || event.type === "retry") {
    const retried = state.status === "idle" ? undefined : state.connector;
    const connector = event.type === "start" ? event.connector : retried;
    if (isCurrent || !connector) return state;
    return { status: "pending", attemptId: event.attemptId, connector, delayed: false };
  }
  if (event.type === "cancel") return state.status === "pending" ? { status: "idle" } : state;
  if (event.type === "reset") return state.status === "failed" ? { status: "idle" } : state;

  // Everything else is a report from the wallet.
  if (!isCurrent || state.status !== "pending") return state;
  if (event.type === "uri") return state.uri === event.uri ? state : { ...state, uri: event.uri };
  if (event.type === "delayed") return state.delayed ? state : { ...state, delayed: true };
  if (event.type === "succeeded") return { status: "idle" };
  const { attemptId, connector } = state;
  return { status: "failed", attemptId, connector, error: event.error };
}

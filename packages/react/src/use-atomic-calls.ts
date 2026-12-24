import { CropsKitError, normalizeError } from "@cropskit/core";
import { sendAtomicCalls, type SendAtomicCallsParameters } from "@cropskit/core/capabilities";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { useConfig } from "wagmi";
import { QUERIES } from "./use-capabilities.ts";

export type BatchState =
  | { status: "idle" }
  /** The wallet is asking the user. */
  | { status: "pending" }
  /** The wallet took it on. Pass `id` to `wagmi`'s `useWaitForCallsStatus` to see it land. */
  | { status: "sent"; id: string }
  | { status: "failed"; error: CropsKitError };

export type AtomicCallsOptions = {
  /** When to give up on the wallet. Defaults to 5 minutes, like `useConnectFlow`. */
  timeoutMs?: number | undefined;
};

export type AtomicCalls = {
  batch: BatchState;
  /** Asks the wallet to run the calls as one. Does nothing while it is asking already. */
  send: <const Calls extends readonly unknown[]>(
    parameters: SendAtomicCallsParameters<Calls>,
  ) => void;
  /** Stops waiting for the wallet, or dismisses the outcome. */
  reset: () => void;
};

const IDLE: BatchState = { status: "idle" };

/**
 * Sends calls that all succeed or all have no effect. If the wallet cannot promise that, the batch
 * fails with `E_ATOMIC_UNSUPPORTED`. It is never split up. A wallet that says nothing makes it fail
 * with `E_CONNECT_TIMEOUT`. If the user approves after that, it still becomes `sent`.
 */
export function useAtomicCalls({ timeoutMs = 5 * 60_000 }: AtomicCallsOptions = {}): AtomicCalls {
  const config = useConfig();
  const queryClient = useQueryClient();
  const [batch, setBatch] = useState(IDLE);
  /** The request that `batch` is about, so that a late answer to an older one is ignored. */
  const asking = useRef<{ isOverdue: boolean }>(undefined);

  const send = useCallback<AtomicCalls["send"]>(
    (parameters) => {
      if (asking.current && !asking.current.isOverdue) return;
      const request = { isOverdue: false };
      asking.current = request;
      setBatch({ status: "pending" });
      const timer = setTimeout(() => {
        request.isOverdue = true;
        if (asking.current === request)
          setBatch({ status: "failed", error: new CropsKitError("E_CONNECT_TIMEOUT") });
      }, timeoutMs);
      const settle = (outcome: BatchState): void => {
        clearTimeout(timer);
        // The wallet may have upgraded the account for this.
        void queryClient.invalidateQueries({ queryKey: [QUERIES] });
        if (asking.current !== request) return;
        asking.current = undefined;
        setBatch(outcome);
      };
      void sendAtomicCalls(config, parameters).then(
        ({ id }) => settle({ status: "sent", id }),
        (error: unknown) => settle({ status: "failed", error: normalizeError(error) }),
      );
    },
    [config, queryClient, timeoutMs],
  );
  const reset = useCallback(() => {
    asking.current = undefined;
    setBatch(IDLE);
  }, []);
  return { batch, send, reset };
}

import { type CropsKitError, normalizeError } from "@cropskit/core";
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
 * fails with `E_ATOMIC_UNSUPPORTED`. It is never split up.
 */
export function useAtomicCalls(): AtomicCalls {
  const config = useConfig();
  const queryClient = useQueryClient();
  const [batch, setBatch] = useState(IDLE);
  /** The request that `batch` is about, so that a late answer to an older one is ignored. */
  const asking = useRef<Promise<BatchState>>(undefined);

  const send = useCallback<AtomicCalls["send"]>(
    (parameters) => {
      if (asking.current) return;
      const answer = sendAtomicCalls(config, parameters).then(
        ({ id }): BatchState => ({ status: "sent", id }),
        (error: unknown): BatchState => ({ status: "failed", error: normalizeError(error) }),
      );
      asking.current = answer;
      setBatch({ status: "pending" });
      void answer.then((outcome) => {
        // The wallet may have upgraded the account for this.
        void queryClient.invalidateQueries({ queryKey: [QUERIES] });
        if (asking.current !== answer) return;
        asking.current = undefined;
        setBatch(outcome);
      });
    },
    [config, queryClient],
  );
  const reset = useCallback(() => {
    asking.current = undefined;
    setBatch(IDLE);
  }, []);
  return { batch, send, reset };
}

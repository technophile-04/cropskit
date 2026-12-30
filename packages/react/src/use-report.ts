import type { CropsKitError } from "@cropskit/core";
import { useCallback, useInsertionEffect, useLayoutEffect, useRef } from "react";
import type { Config } from "wagmi";

export type OnError = (error: CropsKitError) => void;

/**
 * Returns a function that calls the latest `onError`, for as long as the component is there and uses
 * this `config`. It never throws, because what fails in the callback of an app must not change what
 * happens to the wallet.
 */
export function useReport(config: Config, onError: OnError | undefined): OnError {
  // `useEffectEvent` would do for the ref, but React 19.0 and 19.1 do not have it.
  const latest = useRef(onError);
  const inUse = useRef<Config | undefined>(config);
  // Before the layout effects of a child, which may already ask the wallet for something.
  useInsertionEffect(() => {
    latest.current = onError;
  });
  // Strict Mode does both, and then mounts again.
  useLayoutEffect(() => {
    inUse.current = config;
    return () => {
      inUse.current = undefined;
    };
  }, [config]);
  return useCallback(
    async (error) => {
      try {
        // An `async` callback fits the type too, and what it rejects with has to end up somewhere.
        const outcome: unknown = inUse.current === config && latest.current?.(error);
        await outcome;
      } catch (thrown) {
        console.error("[cropskit] `onError` threw an error.", thrown);
      }
    },
    [config],
  );
}

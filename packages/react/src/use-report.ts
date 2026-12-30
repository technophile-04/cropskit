import type { CropsKitError } from "@cropskit/core";
import { useCallback, useInsertionEffect, useLayoutEffect, useRef } from "react";

export type OnError = (error: CropsKitError) => void;

/**
 * Returns a function that calls the latest `onError`, for as long as the component is there. It never
 * throws, because what fails in the callback of an app must not change what happens to the wallet.
 */
export function useReport(onError: OnError | undefined): OnError {
  // `useEffectEvent` would do for the ref, but React 19.0 and 19.1 do not have it.
  const latest = useRef(onError);
  const isGone = useRef(false);
  // Before the layout effects of a child, which may already ask the wallet for something.
  useInsertionEffect(() => {
    latest.current = onError;
  });
  // Strict Mode does both, and then mounts again.
  useLayoutEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
    };
  }, []);
  return useCallback((error) => {
    try {
      if (!isGone.current) latest.current?.(error);
    } catch (thrown) {
      console.error("[cropskit] `onError` threw an error.", thrown);
    }
  }, []);
}

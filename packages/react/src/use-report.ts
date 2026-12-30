import type { CropsKitError } from "@cropskit/core";
import { useCallback, useLayoutEffect, useRef } from "react";

export type OnError = (error: CropsKitError) => void;

/**
 * Returns a function that calls the latest `onError`, for as long as the component is there. It never
 * throws, because what fails in the callback of an app must not change what happens to the wallet.
 */
export function useReport(onError: OnError | undefined): OnError {
  // `useEffectEvent` would do for the ref, but React 19.0 and 19.1 do not have it.
  const latest = useRef(onError);
  useLayoutEffect(() => {
    latest.current = onError;
  });
  useLayoutEffect(
    () => () => {
      latest.current = undefined;
    },
    [],
  );
  return useCallback((error) => {
    try {
      latest.current?.(error);
    } catch (thrown) {
      console.error("[cropskit] `onError` threw an error.", thrown);
    }
  }, []);
}

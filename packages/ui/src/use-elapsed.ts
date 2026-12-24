import { useEffect, useState } from "react";

/** Whether `key` has been the same for this long. Without a key, no time passes. */
export function useElapsed(key: unknown, ms: number): boolean {
  const [elapsed, setElapsed] = useState<unknown>();
  useEffect(() => {
    if (!key) return undefined;
    const timer = setTimeout(() => setElapsed(key), ms);
    return () => clearTimeout(timer);
  }, [key, ms]);
  return Boolean(key) && elapsed === key;
}

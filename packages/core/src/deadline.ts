import { browserEnv } from "./env-browser.ts";
import type { CoreEnv } from "./env.ts";

export const EXPIRED: unique symbol = Symbol("expired");

/** Waits for `work`, but never longer than the deadline. */
export async function withDeadline<T>(
  work: Promise<T>,
  { deadlineMs = 3_000, env = browserEnv }: { deadlineMs?: number; env?: CoreEnv },
): Promise<T | typeof EXPIRED> {
  let cancel: (() => void) | undefined;
  const expiry = new Promise<typeof EXPIRED>((resolve) => {
    cancel = env.schedule(() => resolve(EXPIRED), deadlineMs);
  });
  try {
    return await Promise.race([work, expiry]);
  } finally {
    cancel?.();
  }
}

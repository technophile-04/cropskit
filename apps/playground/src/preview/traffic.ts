/**
 * Counts what leaves the page, before and after the user first clicks. Other people's scripts,
 * images, frames and `fetch` calls show up as resources; sockets do not.
 */
let sockets = 0;
let beforeClick: number | undefined;
const listeners = new Set<() => void>();
const changed = (): void => {
  for (const listener of listeners) listener();
};

const now = (): number =>
  sockets +
  performance
    .getEntriesByType("resource")
    .filter(({ name }) => /^(https?|wss?):/.test(name) && new URL(name).origin !== location.origin)
    .length;

globalThis.WebSocket = class extends WebSocket {
  constructor(url: string | URL, protocols?: string | string[]) {
    super(url, protocols);
    sockets += 1;
    changed();
  }
};
new PerformanceObserver(changed).observe({ type: "resource" });
document.addEventListener(
  "click",
  () => {
    beforeClick ??= now();
    changed();
  },
  { capture: true },
);

export type Traffic = {
  /** Requests that left the page before the user first clicked. */
  before: number;
  /** Requests since then. `undefined` until there was a click. */
  since: number | undefined;
};

export function traffic(): Traffic {
  const total = now();
  const before = beforeClick ?? total;
  return { before, since: beforeClick === undefined ? undefined : total - before };
}

export const onTraffic = (listener: () => void): void => void listeners.add(listener);

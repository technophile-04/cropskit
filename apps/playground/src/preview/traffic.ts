/**
 * Counts what leaves the page before the user first clicks. Other people's scripts, images, frames
 * and `fetch` calls show up as resources; sockets do not.
 */
let sockets = 0;
let frozen: number | undefined;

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
  }
};
document.addEventListener("click", () => (frozen ??= now()), { capture: true });

export const requestsBeforeIntent = (): number => frozen ?? now();

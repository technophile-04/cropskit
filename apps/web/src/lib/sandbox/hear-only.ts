import type { EIP1193Provider } from "viem";

/**
 * Keeps the visitor's own extensions out of a sandbox: nothing on the page hears of any wallet but
 * `known`. Call it before `sandboxConfig`, which asks around at once. Returns a function that stops it.
 */
export function hearOnly(known: readonly EIP1193Provider[]): () => void {
  const onAnnounce = (event: Event): void => {
    const provider: unknown = event instanceof CustomEvent ? event.detail?.provider : undefined;
    if (!known.some((one) => one === provider)) event.stopImmediatePropagation();
  };
  window.addEventListener("eip6963:announceProvider", onAnnounce, { capture: true });
  return () =>
    window.removeEventListener("eip6963:announceProvider", onAnnounce, { capture: true });
}

import { useSyncExternalStore } from "react";

let isFound = false;

/** Asks the extensions of this browser to announce themselves, by EIP-6963. No request leaves the page. */
function listen(onChange: () => void): () => void {
  const onAnnounce = (): void => {
    isFound = true;
    onChange();
  };
  window.addEventListener("eip6963:announceProvider", onAnnounce);
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  return () => window.removeEventListener("eip6963:announceProvider", onAnnounce);
}

/** Whether this browser has a wallet extension. The server cannot know, and says no. */
export const useHasInstalledWallet = (): boolean =>
  useSyncExternalStore(
    listen,
    () => isFound,
    () => false,
  );

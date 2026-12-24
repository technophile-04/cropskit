import { projectWalletState, restoreSession, type WalletState } from "@cropskit/core";
import { useCallback, useSyncExternalStore } from "react";
import { type Config, useConfig } from "wagmi";

const LOADING: WalletState = { status: "loading" };

/** What `wagmi` cannot tell us about a page: whether we are done looking for a session to restore. */
type Page = {
  settled: boolean;
  listeners: Set<() => void>;
  /** The object last handed to React, which needs the same one back while nothing changed. */
  snapshot: WalletState;
};

// Filled in the browser only. A server renders `LOADING` and never gets here.
const pages = new WeakMap<Config, Page>();

/** Starts restoring the session the first time anything on the page asks about its wallet. */
function pageOf(config: Config): Page {
  const known = pages.get(config);
  if (known) return known;

  const page: Page = { settled: false, listeners: new Set(), snapshot: LOADING };
  pages.set(config, page);
  // oxlint-disable-next-line no-underscore-dangle -- `wagmi` has no public way to read this option.
  if (!config._internal.ssr)
    console.warn(
      "[cropskit] Set `ssr: true` in `createConfig`, even in an app without a server. Without it, `wagmi` drops the connected wallet whenever `WagmiProvider` renders again.",
    );
  void restoreSession(config).then(() => {
    page.settled = true;
    for (const listener of page.listeners) listener();
  });
  return page;
}

export function watchWallet(config: Config, onChange: () => void): () => void {
  const { listeners } = pageOf(config);
  listeners.add(onChange);
  const unsubscribe = config.subscribe((state) => state, onChange);
  return () => {
    listeners.delete(onChange);
    unsubscribe();
  };
}

export function readWallet(config: Config): WalletState {
  const page = pages.get(config);
  if (!page) return LOADING;
  const wallet = projectWalletState(config);
  const next = wallet.status === "disconnected" && !page.settled ? LOADING : wallet;
  if (!isSame(page.snapshot, next)) page.snapshot = next;
  return page.snapshot;
}

function isSame(a: WalletState, b: WalletState): boolean {
  const fields = new Map<string, unknown>(Object.entries(a));
  return Object.entries(b).every(([field, value]) => fields.get(field) === value);
}

/**
 * The Wallet State, kept up to date. It is `loading` on the server, while hydrating, and until the
 * last session is restored or given up on, so a returning user never sees a "Connect" button flash.
 */
export function useWallet(): WalletState {
  const config = useConfig();
  return useSyncExternalStore(
    useCallback((onChange) => watchWallet(config, onChange), [config]),
    () => readWallet(config),
    () => LOADING,
  );
}

/**
 * Restores the last session in an app that reads its wallet through `wagmi`'s hooks alone. Renders
 * nothing. `useWallet` does the same, so an app that uses it anywhere on the page can skip this.
 */
export function CropsKitSession(): null {
  useWallet();
  return null;
}

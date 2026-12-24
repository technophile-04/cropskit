import type { SiweAdapter } from "@cropskit/core/siwe";
import { useMemo, useState, useSyncExternalStore } from "react";
import { useConfig } from "wagmi";
import { LOADING, type SiweState, type SiweStore, siweStoreOf } from "./siwe-store.ts";

export type Siwe = { session: SiweState } & Pick<SiweStore, "signIn" | "cancel" | "signOut">;

/**
 * Signs the user in with their wallet, and tells whether they are. Every component that passes the
 * same adapter shares one attempt and one session, so create the adapter once, outside of them. A
 * component keeps the first adapter it got.
 *
 * An attempt ends when the user changes account or chain, or disconnects. The session ends when they
 * change account or disconnect, on the server too.
 */
export function useSiwe(adapter: SiweAdapter): Siwe {
  const config = useConfig();
  const [first] = useState(adapter);
  const store = useMemo(() => siweStoreOf(config, first), [config, first]);
  const session = useSyncExternalStore(store.subscribe, store.read, () => LOADING);
  return useMemo(() => {
    const { signIn, cancel, signOut } = store;
    return { session, signIn, cancel, signOut };
  }, [session, store]);
}

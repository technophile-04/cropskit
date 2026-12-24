/**
 * Stands in for `thirdweb/react` 5.122, around real `thirdweb/wallets` providers. It copies what
 * matters to an adapter from the real SDK: closing the window rejects without a reason,
 * disconnecting returns nothing, and `<AutoConnect />` is what brings a wallet back after a reload.
 */
import { useEffect, useSyncExternalStore } from "react";
import { vi } from "vite-plus/test";

type Chain = { id: number };
type Listener = (payload: unknown) => void;

/** A thirdweb wallet with an account that records what it is asked to send. */
export function createWallet(address: string) {
  const listeners = new Map<string, Set<Listener>>();
  const emit = (event: string, payload?: unknown) => {
    for (const listener of Array.from(listeners.get(event) ?? [])) listener(payload);
  };
  let chain: Chain | undefined = { id: 1 };
  const sent = vi.fn(async (_transaction: unknown) => ({
    transactionHash: `0x${"ab".repeat(32)}`,
  }));
  return {
    id: "inApp",
    sent,
    getAccount: () => ({
      address,
      sendTransaction: sent,
      signMessage: async () => "0xsigned",
    }),
    getChain: () => chain,
    async switchChain(next: Chain) {
      chain = next;
      emit("chainChanged", next);
    },
    async disconnect() {
      await onLogout();
      chain = undefined;
      emit("disconnect");
    },
    subscribe(event: string, listener: Listener) {
      listeners.set(event, (listeners.get(event) ?? new Set()).add(listener));
      return () => void listeners.get(event)?.delete(listener);
    },
  };
}
type Wallet = ReturnType<typeof createWallet>;

/** Asks thirdweb's servers to end the session, which can fail. */
const onLogout = vi.fn<() => Promise<void>>();

const START = { status: "unknown", wallet: undefined as Wallet | undefined };
let state = START;
/** What thirdweb keeps in `localStorage`. */
let stored: Wallet | undefined;
const listeners = new Set<() => void>();

/** What the user and the network do to thirdweb. */
export const thirdweb = {
  /** Called when thirdweb opens its window. Resolve with the wallet, or reject to close it. */
  onOpen: vi.fn<(options: object) => Promise<Wallet>>(),
  onLogout,
  onAutoConnect: vi.fn<(props: object) => void>(),
  wallet: () => state.wallet,
  update(next: Partial<typeof START>): void {
    state = { ...state, ...next };
    for (const listener of Array.from(listeners)) listener();
  },
  reset(): void {
    stored = undefined;
    onLogout.mockReset().mockResolvedValue(undefined);
    thirdweb.onOpen
      .mockReset()
      .mockImplementation(async () => createWallet("0x70997970C51812dc3A010C7d01b50e0d17dc79C8"));
    thirdweb.onAutoConnect.mockReset().mockImplementation(() => thirdweb.autoConnect());
    thirdweb.update(START);
  },
  /** A new page forgets everything that is not in storage. */
  reload: () => thirdweb.update(START),
  autoConnect: () => thirdweb.setActive(stored),
  setActive(wallet: Wallet | undefined): void {
    stored = wallet;
    // The active wallet counts until it says that it disconnected.
    wallet?.subscribe("disconnect", () => {
      if (stored === wallet) thirdweb.setActive(undefined);
    });
    thirdweb.update({ wallet, status: wallet ? "connected" : "disconnected" });
  },
};

const useStore = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => state,
  );
export const useActiveWalletConnectionStatus = () => useStore().status;
export const useActiveWallet = () => useStore().wallet;
export const useActiveAccount = () => useStore().wallet?.getAccount();

async function connect(options: object) {
  const wallet = await thirdweb.onOpen(options);
  thirdweb.setActive(wallet);
  return wallet;
}
export const useConnectModal = () => ({ connect, isConnecting: false });

function disconnect(wallet: Wallet): void {
  thirdweb.setActive(undefined);
  void wallet.disconnect().catch(() => undefined);
}
export const useDisconnect = () => ({ disconnect });

export function AutoConnect(props: object) {
  useEffect(() => {
    if (state.status === "unknown") thirdweb.onAutoConnect(props);
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the real one runs once per page, too.
  }, []);
  return null;
}

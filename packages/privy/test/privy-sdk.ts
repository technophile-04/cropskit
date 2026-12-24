/**
 * Stands in for `@privy-io/react-auth@3.54`. It copies what matters to an adapter from the real SDK:
 * an embedded wallet's provider is new on every call and stays on the chain it was made for, `login`
 * does nothing for a user who is logged in, and closing the window is an error code.
 */
import { mockWallet } from "@cropskit/testing";
import { useEffect, useSyncExternalStore } from "react";
import { vi } from "vite-plus/test";

type Account = { address: `0x${string}`; client: "privy" | "browser" };
type Callbacks = {
  onComplete?: (result: { user: unknown }) => void;
  onSuccess?: (result: { wallet: { address: string } }) => void;
  onError?: (code: string) => void;
};

export const EMBEDDED: Account = {
  address: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
  client: "privy",
};
export const EXTENSION: Account = {
  address: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
  client: "browser",
};

const START = {
  ready: true,
  /** The wallets of the user, or `null` when nobody is logged in. */
  accounts: null as readonly Account[] | null,
  /** The wallets the page can reach: not a locked extension, nor an embedded one that still loads. */
  reachable: [] as readonly Account[],
  chains: {} as Readonly<Record<string, number>>,
};
let state = START;
let loginCallbacks: Callbacks = {};
let connectCallbacks: Callbacks = {};
const listeners = new Set<() => void>();

const toUser = (accounts: readonly Account[]) => ({
  linkedAccounts: accounts.map(({ address, client }) => ({
    type: "wallet",
    chainType: "ethereum",
    address,
    walletClientType: client,
  })),
});

/** What the user and the network do to Privy. */
export const privy = {
  /** Called for each window that Privy opens. */
  onLogin: vi.fn(),
  onConnectWallet: vi.fn(),
  update(next: Partial<typeof START>): void {
    state = { ...state, ...next };
    for (const listener of Array.from(listeners)) listener();
  },
  reset(next: Partial<typeof START> = {}): void {
    privy.onLogin.mockReset().mockImplementation(() => privy.logIn(EMBEDDED));
    privy.onConnectWallet.mockReset();
    privy.update({ ...START, ...next });
  },
  logIn(...accounts: Account[]): void {
    privy.update({ accounts, reachable: accounts });
    loginCallbacks.onComplete?.({ user: toUser(accounts) });
  },
  isLoggedIn: (): boolean => state.accounts !== null,
  logOut: () => privy.update({ accounts: null, reachable: [] }),
  failLogin: (code: string) => loginCallbacks.onError?.(code),
  /** The user picks a browser wallet, which need not be one that they linked. */
  pickWallet(account: Account): void {
    privy.update({ reachable: [...state.reachable, account] });
    connectCallbacks.onSuccess?.({ wallet: { address: account.address } });
  },
  failConnectWallet: (code: string) => connectCallbacks.onError?.(code),
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
function useStore() {
  return useSyncExternalStore(subscribe, () => state);
}

export function usePrivy() {
  const { ready, accounts } = useStore();
  return {
    ready,
    authenticated: ready && accounts !== null,
    user: accounts && toUser(accounts),
    logout: async () => privy.logOut(),
  };
}

const extension = mockWallet({ accounts: [EXTENSION.address], isAuthorized: true });

export function useWallets() {
  const { ready, accounts, reachable, chains } = useStore();
  const wallets = reachable.map(({ address, client }) => {
    const chainId = chains[address] ?? 1;
    return {
      address,
      chainId: `eip155:${chainId}`,
      walletClientType: client,
      linked: accounts?.some((account) => account.address === address) ?? false,
      switchChain: async (target: number) =>
        privy.update({ chains: { ...state.chains, [address]: target } }),
      getEthereumProvider: async () =>
        client === "privy"
          ? mockWallet({ accounts: [address], isAuthorized: true, chainId }).provider
          : extension.provider,
    };
  });
  return { ready, wallets };
}

export function useLogin(callbacks: Callbacks) {
  useEffect(() => {
    loginCallbacks = callbacks;
  });
  return { login: () => (state.accounts ? undefined : void setTimeout(privy.onLogin)) };
}

export function useConnectWallet(callbacks: Callbacks) {
  useEffect(() => {
    connectCallbacks = callbacks;
  });
  return { connectWallet: () => void setTimeout(privy.onConnectWallet) };
}

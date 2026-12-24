/**
 * Stands in for `@getpara/react-sdk@3.33` and its `/evm/actions`. It copies what matters to an
 * adapter from the real SDK: the account loads after the client is ready, the window closes the same
 * way whether or not the user logged in, and the wallet is a `viem` account that signs locally.
 */
import { useSyncExternalStore } from "react";
import { createWalletClient, type Hex, type WalletClientConfig } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { vi } from "vite-plus/test";

type Wallet = { type: string; address: string; isExternal?: boolean };

const KEYS: readonly Hex[] = [
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
];
const accounts = KEYS.map((key) => privateKeyToAccount(key));
export const [ALICE, BOB] = accounts.map(({ address }) => ({ type: "EVM", address }));

const START = {
  isReady: true,
  error: null as Error | null,
  isOpen: false,
  isLoading: false,
  /** The user's wallets, or `undefined` when nobody is logged in. */
  wallets: undefined as readonly (Wallet | undefined)[] | undefined,
  selected: undefined as Wallet | undefined,
};
let state = START;
const listeners = new Set<() => void>();
const client = { isFullyLoggedIn: () => para.onCheck() };

/** What the user and the network do to Para. */
export const para = {
  /** Called when Para opens its window. */
  onOpen: vi.fn(),
  /** Called when the app asks whether the user finished logging in, which takes a request. */
  onCheck: vi.fn<() => Promise<boolean>>(),
  update(next: Partial<typeof START>): void {
    state = { ...state, ...next };
    for (const listener of Array.from(listeners)) listener();
  },
  reset(): void {
    para.onOpen.mockReset().mockImplementation(() => para.logIn(ALICE));
    para.onCheck.mockReset().mockImplementation(async () => para.isLoggedIn());
    para.update(START);
  },
  logIn: (...wallets: (Wallet | undefined)[]) =>
    para.update({ wallets, selected: wallets[0], isOpen: false }),
  close: () => para.update({ isOpen: false }),
  isLoggedIn: (): boolean => state.wallets !== undefined,
  logOut: () => para.update({ wallets: undefined, selected: undefined }),
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
const useStore = () => useSyncExternalStore(subscribe, () => state);

function openModal(): void {
  para.update({ isOpen: true });
  setTimeout(para.onOpen);
}
const logoutAsync = async () => para.logOut();

export const useClient = () => client;
export const useParaStatus = () => useStore();
export const useWallet = () => ({ data: useStore().selected });
export const useModal = () => ({ isOpen: useStore().isOpen, openModal });
export const useLogout = () => ({ logoutAsync });
export function useAccount() {
  const { isLoading, wallets } = useStore();
  const isConnected = wallets !== undefined;
  return { isLoading, isConnected, embedded: { isConnected, wallets } };
}

export async function getViemClient(options: {
  address: string;
  walletClientConfig: WalletClientConfig;
}) {
  const account = accounts.find(({ address }) => address === options.address);
  return account ? createWalletClient({ ...options.walletClientConfig, account }) : null;
}

/**
 * Stands in for `@dynamic-labs/sdk-react-core@5.27`. It copies what matters to an adapter from the
 * real SDK: wallets hand out `viem` clients that stay on their chain, an embedded wallet that does
 * not support a chain quietly goes to its first one, and closing the window is an event.
 */
import { mockWallet } from "@cropskit/testing";
import { useEffect, useSyncExternalStore } from "react";
import { createWalletClient, custom } from "viem";
import { base, mainnet } from "viem/chains";
import { vi } from "vite-plus/test";

const SUPPORTED = [mainnet, base];

/** An embedded wallet that lives on Dynamic's servers. */
export function embeddedWallet(address: `0x${string}`, chain = "EVM") {
  return {
    address,
    chain,
    switchNetwork: async (chainId: number) =>
      dynamic.update({ network: SUPPORTED.find(({ id }) => id === chainId)?.id ?? mainnet.id }),
    getNetwork: async () => state.network,
    async getWalletClient() {
      const { provider } = mockWallet({
        accounts: [address],
        isAuthorized: true,
        chainId: state.network,
      });
      return createWalletClient({
        account: address,
        chain: SUPPORTED.find(({ id }) => id === state.network),
        // This account can never switch by itself.
        transport: custom({
          request: (request) =>
            request.method === "wallet_switchEthereumChain"
              ? Promise.reject(new Error("The node does not know this method."))
              : provider.request(request),
        }),
      });
    },
  };
}
export const ALICE = embeddedWallet("0x70997970C51812dc3A010C7d01b50e0d17dc79C8");
export const BOB = embeddedWallet("0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC");

const START = {
  sdkHasLoaded: true,
  loadingNetwork: false,
  network: mainnet.id as number,
  authMode: "connect-and-sign",
  user: undefined as { userId: string } | undefined,
  primaryWallet: null as typeof ALICE | null,
};
let state = START;
const listeners = new Set<() => void>();
const events = new EventTarget();

/** What the user and the network do to Dynamic. */
export const dynamic = {
  /** Called when Dynamic opens its window. */
  onOpen: vi.fn(),
  update(next: Partial<typeof START>): void {
    state = { ...state, ...next };
    for (const listener of Array.from(listeners)) listener();
  },
  reset(): void {
    dynamic.onOpen.mockReset().mockImplementation(() => dynamic.logIn(ALICE));
    dynamic.update(START);
  },
  emit: (event: string) => events.dispatchEvent(new Event(event)),
  logIn(primaryWallet: typeof ALICE | null): void {
    dynamic.update({ user: { userId: "alice" }, primaryWallet });
    dynamic.emit("authFlowClose");
  },
  cancel(): void {
    dynamic.emit("authFlowClose");
    dynamic.emit("authFlowCancelled");
  },
  isLoggedIn: (): boolean => state.user !== undefined,
  logOut: () => dynamic.update({ user: undefined, primaryWallet: null }),
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
const setShowAuthFlow = (show: boolean) => {
  if (show) setTimeout(dynamic.onOpen);
};
const handleLogOut = async () => dynamic.logOut();

export function useDynamicContext() {
  return { ...useSyncExternalStore(subscribe, () => state), setShowAuthFlow, handleLogOut };
}

export function useDynamicEvents(event: string, listener: () => void) {
  useEffect(() => {
    events.addEventListener(event, listener);
    return () => events.removeEventListener(event, listener);
  });
}

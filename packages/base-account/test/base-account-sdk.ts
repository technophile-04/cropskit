/**
 * Stands in for `@base-org/account@2.6`. It copies what matters to an adapter from the real SDK:
 * creating it reaches the network, telemetry is on unless it is `false`, the account outlives the
 * page, and closing the window is a "Request rejected" with code 4001.
 */
import { vi } from "vite-plus/test";

type Options = { appName?: string; appChainIds?: number[]; preference?: { telemetry?: boolean } };
type Request = { method: string; params?: readonly Record<string, unknown>[] };

const ALICE = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
export const SIGNED = { message: "app.example wants you to sign in", signature: "0x5160" };

/** What the user and the browser do to Base Account, and what the app asked of it. */
export const baseAccount = {
  /** Called when the window opens. Reject to close it. */
  onOpen: vi.fn<(request: Record<string, unknown> | undefined) => unknown>(),
  created: [] as Options[],
  account: undefined as string | undefined,
  /** Logs the user out from Base Account's side. */
  end: (): unknown => undefined,
  reset(): void {
    baseAccount.onOpen.mockReset();
    baseAccount.created = [];
    baseAccount.account = undefined;
  },
};
export const closeWindow = () =>
  Promise.reject(Object.assign(new Error("Request rejected"), { code: 4001 }));

export function createBaseAccountSDK(options: Options) {
  baseAccount.created.push(options);
  // Checks the page's Cross-Origin-Opener-Policy, as the real one does.
  void fetch(window.location.origin, { method: "HEAD" }).catch(() => undefined);
  const listeners = new Map<string, Set<(payload: unknown) => void>>();
  let chainId = "0x1";
  const emit = (event: string, payload: unknown) =>
    listeners.get(event)?.forEach((listener) => listener(payload));

  const provider = {
    on(event: string, listener: (payload: unknown) => void) {
      listeners.set(event, (listeners.get(event) ?? new Set()).add(listener));
    },
    removeListener: (event: string, listener: (payload: unknown) => void) =>
      void listeners.get(event)?.delete(listener),
    async request({ method, params: [param] = [] }: Request) {
      if (method === "eth_chainId") return chainId;
      if (method === "eth_accounts") return baseAccount.account ? [baseAccount.account] : [];
      if (method === "wallet_switchEthereumChain") {
        chainId = String(param?.["chainId"]);
        emit("chainChanged", chainId);
        return null;
      }
      if (method !== "wallet_connect") throw new Error(`Unexpected ${method}`);
      await baseAccount.onOpen(param);
      baseAccount.account = ALICE;
      const wanted = Object(param?.["capabilities"]);
      const capabilities = "signInWithEthereum" in wanted ? { signInWithEthereum: SIGNED } : {};
      // The real one reports addresses in lower case or not, depending on the account.
      return { accounts: [{ address: ALICE.toLowerCase(), capabilities }], chainIds: [chainId] };
    },
    async disconnect() {
      baseAccount.account = undefined;
      emit("disconnect", { code: 4900 });
    },
  };
  baseAccount.end = () => provider.disconnect();
  return { getProvider: () => provider };
}

/**
 * Stands in for `@base-org/account@2.6`. It copies what matters to an adapter from the real SDK:
 * creating it reaches the network, telemetry is on unless it is `false`, the account outlives the
 * page, and closing the window is a "Request rejected" with code 4001. It signs in with an ordinary
 * key, where the real one has a smart account.
 */
import type { Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { createSiweMessage } from "viem/siwe";
import { vi } from "vite-plus/test";

type Options = { appName?: string; appChainIds?: number[]; preference?: { telemetry?: boolean } };
type Request = { method: string; params?: readonly Record<string, unknown>[] };

// The second Hardhat account.
const alice = privateKeyToAccount(
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
);
const ALICE = alice.address;

type SignInRequest = { nonce: string; chainId: Hex; domain?: string; uri?: string };

/** Fills in the page's own `domain` and `uri` if the app left them out, as ERC-7846 says. */
async function signIn({ nonce, chainId, domain, uri }: SignInRequest) {
  const message = createSiweMessage({
    address: ALICE,
    chainId: Number(chainId),
    domain: domain ?? window.location.host,
    nonce,
    uri: uri ?? window.location.origin,
    version: "1",
  });
  return { message, signature: await alice.signMessage({ message }) };
}

/** What the user and the browser do to Base Account, and what the app asked of it. */
export const baseAccount = {
  /** Called when the window opens. Reject to close it. */
  onOpen: vi.fn<(request: Record<string, unknown> | undefined) => unknown>(),
  /** Called when the app checks who is logged in. Reject or wait to hold it up. */
  onCheck: vi.fn<() => unknown>(),
  created: [] as Options[],
  account: undefined as string | undefined,
  /** Logs the user out from Base Account's side. */
  end: (): unknown => undefined,
  reset(): void {
    baseAccount.onOpen.mockReset();
    baseAccount.onCheck.mockReset();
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
      if (method === "eth_accounts") {
        await baseAccount.onCheck();
        return baseAccount.account ? [baseAccount.account] : [];
      }
      if (method === "wallet_switchEthereumChain") {
        chainId = String(param?.["chainId"]);
        emit("chainChanged", chainId);
        return null;
      }
      if (method !== "wallet_connect") throw new Error(`Unexpected ${method}`);
      await baseAccount.onOpen(param);
      baseAccount.account = ALICE;
      const { signInWithEthereum: wanted } = Object(param?.["capabilities"]);
      const capabilities = wanted ? { signInWithEthereum: await signIn(wanted) } : {};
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

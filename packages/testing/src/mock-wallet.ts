import { createConnector, type CreateConnectorFn } from "@wagmi/core";
import {
  type Address,
  type EIP1193Provider,
  getAddress,
  type Hex,
  numberToHex,
  SwitchChainError,
} from "viem";

export type MockWalletOptions = {
  /** Connector id. Defaults to the wallet's `rdns`, then `"mock"`. */
  id?: string;
  name?: string;
  icon?: string;
  rdns?: string | readonly string[];
  /** Accounts the user shares. Defaults to the first Hardhat and Anvil account. */
  accounts?: readonly [Address, ...Address[]];
  /** Chain the wallet starts on, whether or not the app supports it. Defaults to mainnet. */
  chainId?: number;
  /**
   * Whether the user approved this site on an earlier visit. Pass a function to script the
   * answer, for example one that never settles. Connecting or disconnecting replaces it.
   */
  isAuthorized?: boolean | (() => Promise<boolean>);
  /** How long the user takes to answer a prompt. `Infinity` leaves it open forever. */
  connectDelayMs?: number;
  /** What the wallet rejects with instead of connecting. */
  failOnConnect?: Error;
  /** Answers a request to switch chain: resolve to approve it, or reject as the wallet would. */
  onSwitchChain?: (chainId: number) => Promise<void>;
  /** `wallet_getCapabilities` response by chain, with `"0x0"` for every chain. Unsupported if left out. */
  eip5792Capabilities?: Record<Hex, Record<string, unknown>>;
  /**
   * Answers by method name, such as `personal_sign` or `wallet_sendCalls`. They get the request's
   * params, may throw what a wallet would, and win over what this wallet does by itself.
   */
  // oxlint-disable-next-line typescript/no-explicit-any -- the params depend on the method.
  answers?: Partial<Record<string, (params: readonly any[]) => unknown>>;
};

/** A scripted wallet: pass it to `connectors`, then drive it from the wallet's side. */
export type MockWallet = CreateConnectorFn & {
  /** The wallet's EIP-1193 provider, for code that talks to one directly. */
  readonly provider: EIP1193Provider;
  /** How many times the wallet has opened its UI. */
  promptCount(): number;
  /** Announces the wallet over EIP-6963, as an extension does. Returns a function that stops it. */
  announce(): () => void;
  /** The user picks other accounts in the wallet, or revokes the site with `[]`. */
  emitAccountsChanged(accounts: readonly Address[]): void;
  /** The user switches chain in the wallet. */
  emitChainChanged(chainId: number): void;
  /** The wallet loses its connection. */
  emitDisconnect(): void;
};

const BLANK_ICON = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>";

/** An error shaped as wallets send them: a plain `Error` with an EIP-1193 or JSON-RPC code. */
export function rpcError(code: number, message: string): Error {
  return Object.assign(new Error(message), { code });
}

type Listener = (payload: unknown) => void;
type Request = { method: string; params?: unknown };

/** The wallet's own state and EIP-1193 surface. It outlives any one app, like a real wallet. */
function createWallet(options: MockWalletOptions) {
  const listeners = new Map<string, Set<Listener>>();
  const emit = (event: string, payload: unknown): void => {
    // Copied because handlers unsubscribe while the event is being delivered.
    for (const listener of Array.from(listeners.get(event) ?? [])) listener(payload);
  };

  let accounts: readonly Address[] = options.accounts ?? [
    "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
  ];
  let chainId = options.chainId ?? 1;
  let authorization = options.isAuthorized ?? false;
  let prompts = 0;
  let promptOpen = false;

  async function sharedAccounts(): Promise<readonly Address[]> {
    const allowed = typeof authorization === "function" ? await authorization() : authorization;
    return allowed ? accounts : [];
  }

  async function prompt(): Promise<readonly Address[]> {
    if (promptOpen) throw rpcError(-32002, "Request already pending. Please open the wallet.");
    promptOpen = true;
    prompts += 1;
    try {
      const { connectDelayMs: delay = 0, failOnConnect } = options;
      // Timers treat Infinity as zero, so an unanswered prompt needs a promise that never settles.
      if (delay === Infinity) await new Promise(() => {});
      if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
      if (failOnConnect) throw failOnConnect;
    } finally {
      promptOpen = false;
    }
    setAccounts(accounts);
    return accounts;
  }

  function setAccounts(next: readonly Address[]): void {
    authorization = next.length > 0;
    if (authorization) accounts = next;
    emit("accountsChanged", [...next]);
  }

  function setChain(next: number): void {
    chainId = next;
    emit("chainChanged", numberToHex(next));
  }

  async function request({ method, params }: Request): Promise<unknown> {
    const list = Array.isArray(params) ? params : [];
    const answer = options.answers?.[method];
    if (answer) return answer(list);
    const [first, second] = list;
    switch (method) {
      case "eth_chainId":
        return numberToHex(chainId);
      case "eth_accounts":
        return sharedAccounts();
      case "eth_requestAccounts":
        return authorization === true ? accounts : prompt();
      case "wallet_requestPermissions":
        return [
          {
            parentCapability: "eth_accounts",
            caveats: [{ type: "restrictReturnedAccounts", value: await prompt() }],
          },
        ];
      case "wallet_revokePermissions":
        setAccounts([]);
        return null;
      case "wallet_switchEthereumChain":
        await options.onSwitchChain?.(Number(first.chainId));
        setChain(Number(first.chainId));
        return null;
      case "wallet_getCapabilities": {
        if (!options.eip5792Capabilities) break;
        const chains: readonly Hex[] | undefined = second;
        return Object.fromEntries(
          Object.entries(options.eip5792Capabilities).filter(
            ([chain]) =>
              chain === "0x0" ||
              chains === undefined ||
              chains.some((asked) => BigInt(asked) === BigInt(chain)),
          ),
        );
      }
    }
    throw rpcError(4200, `The mock wallet does not support ${method}.`);
  }

  const provider = {
    request,
    on(event: string, listener: Listener): void {
      listeners.set(event, (listeners.get(event) ?? new Set()).add(listener));
    },
    removeListener(event: string, listener: Listener): void {
      listeners.get(event)?.delete(listener);
    },
  };
  return {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- viem types `request` per method; this one function answers them all.
    provider: provider as unknown as EIP1193Provider,
    promptCount: () => prompts,
    emitAccountsChanged: setAccounts,
    emitChainChanged: setChain,
    emitDisconnect: () => emit("disconnect", rpcError(4900, "The wallet is disconnected.")),
  };
}

/**
 * A deterministic wallet for tests. Its state lives in the returned value, so passing the same one
 * to two `createConfig` calls simulates a page reload.
 */
export function mockWallet(options: MockWalletOptions = {}): MockWallet {
  const wallet = createWallet(options);
  const { provider } = wallet;
  const { icon, name = "Mock Wallet", rdns } = options;
  const mainRdns = typeof rdns === "string" ? rdns : rdns?.[0];

  const connector = createConnector<EIP1193Provider>(({ chains, emitter }) => {
    let stopListening: (() => void) | undefined;

    return {
      id: options.id ?? mainRdns ?? "mock",
      name,
      type: "mock",
      icon,
      rdns,
      async connect({ chainId, isReconnecting, withCapabilities } = {}) {
        const accounts = isReconnecting
          ? await this.getAccounts()
          : (await provider.request({ method: "eth_requestAccounts" })).map((a) => getAddress(a));
        if (accounts.length === 0) throw rpcError(4100, "The site is not authorized.");

        if (!stopListening) {
          const onAccountsChanged = this.onAccountsChanged.bind(this);
          const onChainChanged = this.onChainChanged.bind(this);
          const onDisconnect = this.onDisconnect.bind(this);
          provider.on("accountsChanged", onAccountsChanged);
          provider.on("chainChanged", onChainChanged);
          provider.on("disconnect", onDisconnect);
          stopListening = () => {
            provider.removeListener("accountsChanged", onAccountsChanged);
            provider.removeListener("chainChanged", onChainChanged);
            provider.removeListener("disconnect", onDisconnect);
            stopListening = undefined;
          };
        }

        if (chainId !== undefined && chainId !== (await this.getChainId()))
          await this.switchChain?.({ chainId });
        return {
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- wagmi's own connectors cast here: the type depends on `withCapabilities`.
          accounts: (withCapabilities
            ? accounts.map((address) => ({ address, capabilities: {} }))
            : accounts) as never,
          chainId: await this.getChainId(),
        };
      },
      async disconnect() {
        stopListening?.();
        await provider.request({
          method: "wallet_revokePermissions",
          params: [{ eth_accounts: {} }],
        });
      },
      async getAccounts() {
        return (await provider.request({ method: "eth_accounts" })).map((a) => getAddress(a));
      },
      async getChainId() {
        return Number(await provider.request({ method: "eth_chainId" }));
      },
      async getProvider() {
        return provider;
      },
      async isAuthorized() {
        return (await this.getAccounts()).length > 0;
      },
      async switchChain({ chainId }) {
        const chain = chains.find(({ id }) => id === chainId);
        if (!chain) throw new SwitchChainError(new Error("Chain not configured."));
        await provider.request({
          method: "wallet_switchEthereumChain",
          params: [{ chainId: numberToHex(chainId) }],
        });
        return chain;
      },
      onAccountsChanged(accounts) {
        if (accounts.length === 0) this.onDisconnect();
        else emitter.emit("change", { accounts: accounts.map((a) => getAddress(a)) });
      },
      onChainChanged(chainId) {
        emitter.emit("change", { chainId: Number(chainId) });
      },
      onDisconnect() {
        stopListening?.();
        emitter.emit("disconnect");
      },
    };
  });

  return Object.assign(connector as CreateConnectorFn, wallet, {
    announce() {
      if (mainRdns === undefined) throw new Error("Give the mock wallet an `rdns` to announce it.");
      const info = { uuid: crypto.randomUUID(), name, icon: icon ?? BLANK_ICON, rdns: mainRdns };
      const detail = Object.freeze({ info: Object.freeze(info), provider });
      const dispatch = (): void =>
        void window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail }));
      window.addEventListener("eip6963:requestProvider", dispatch);
      dispatch();
      return () => window.removeEventListener("eip6963:requestProvider", dispatch);
    },
  });
}

/** What every connector that gets an EIP-1193 provider from elsewhere has to keep track of. */
import { type CreateConnectorFn, ProviderNotFoundError } from "@wagmi/core";
import { type EIP1193Provider, getAddress } from "viem";
import { accountsOf, chainIdOf, switchChain } from "./eip1193.ts";

type Connector = ReturnType<CreateConnectorFn>;
/** The part of a connector that is the same whoever the provider comes from. */
type Methods = Pick<
  Connector,
  "getAccounts" | "getChainId" | "onAccountsChanged" | "onChainChanged" | "onDisconnect"
> & {
  getProvider: () => Promise<EIP1193Provider | undefined>;
  switchChain: NonNullable<Connector["switchChain"]>;
};

type HolderOptions = Pick<Parameters<CreateConnectorFn>[0], "chains" | "emitter"> & {
  /** What an attempt that is called off rejects with. */
  calledOff: () => Error;
  /** Runs when the session ended on the wallet's side. */
  onLost: () => void;
};

export class ProviderHolder {
  readonly methods: Methods;
  provider: EIP1193Provider | undefined;
  /** Set for as long as `wagmi` has, or is about to have, a connection to `provider`. */
  stopListening: (() => void) | undefined;
  /** Changes whenever a session starts or ends, which makes answers under way outdated. */
  generation = 0;
  /** Aborts every attempt under way. */
  #abort = new AbortController();
  readonly #calledOff: () => Error;

  constructor({ chains, emitter, calledOff, onLost }: HolderOptions) {
    this.#calledOff = calledOff;
    const ask = (): EIP1193Provider => {
      if (!this.provider) throw new ProviderNotFoundError();
      return this.provider;
    };
    const onDisconnect = (): void => {
      this.end();
      onLost();
      emitter.emit("disconnect");
    };
    this.methods = {
      getAccounts: async () => accountsOf(ask()),
      getChainId: async () => chainIdOf(ask()),
      getProvider: async () => this.provider,
      switchChain: async (options) => switchChain(ask(), chains, options),
      onAccountsChanged(accounts) {
        if (accounts.length === 0) onDisconnect();
        else emitter.emit("change", { accounts: accounts.map((a) => getAddress(a)) });
      },
      onChainChanged: (chainId) => emitter.emit("change", { chainId: Number(chainId) }),
      onDisconnect,
    };
  }

  /**
   * Runs a try at connecting. It rejects as soon as it is called off, whatever `work` still waits
   * for. `work` goes on by itself, so it has to look at `signal` before it changes anything.
   */
  attempt<T>(work: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const { signal } = this.#abort;
    return new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason));
      work(signal).then(resolve, reject);
    });
  }

  /** Calls off every attempt under way. */
  callOff(): void {
    this.#abort.abort(this.#calledOff());
    this.#abort = new AbortController();
  }

  /** Connects to a provider in place of the last one. */
  take(provider: EIP1193Provider): void {
    this.release();
    this.provider = provider;
    const { onAccountsChanged, onChainChanged, onDisconnect } = this.methods;
    const listen = (on: "on" | "removeListener"): void => {
      provider[on]("accountsChanged", onAccountsChanged);
      provider[on]("chainChanged", onChainChanged);
      provider[on]("disconnect", onDisconnect);
    };
    listen("on");
    this.stopListening = () => listen("removeListener");
  }

  /** Lets go of the provider. */
  release(): void {
    this.generation += 1;
    this.provider = undefined;
    this.stopListening?.();
    this.stopListening = undefined;
  }

  /** Lets go of the provider, and calls off every attempt. */
  end(): void {
    this.release();
    this.callOff();
  }
}

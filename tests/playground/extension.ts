/** What the test reads and scripts from outside, on the `window` of the page. */
export type FakeExtension = {
  /** Every request that opened the wallet's window. */
  prompts: { method: string; params: unknown }[];
  /** How the user answers the next ones, in order. Without an answer the window stays open. */
  answers: ("approve" | "reject")[];
  /** The user picks another account in the wallet. */
  changeAccount: (address: string) => void;
  /** How long the wallet takes to say which accounts it shares, as one does that is waking up. */
  accountsDelayMs: number;
};
declare global {
  interface Window {
    fakeExtension?: FakeExtension;
  }
}

type Options = {
  name: string;
  rdns: string;
  /** Rainbow and Phantom set `"all_frames": false`, so they are missing inside an `<iframe>`. */
  allFrames: boolean;
};

/**
 * Runs in the page, before its scripts, as a browser extension does: a wallet that announces itself
 * over EIP-6963 and owns a `window.ethereum` that nobody else can replace.
 */
export function installExtension({ name, rdns, allFrames }: Options): void {
  if (!allFrames && window !== window.top) return;
  let account = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
  const listeners = new Set<(accounts: string[]) => void>();
  const state: FakeExtension = {
    prompts: [],
    answers: [],
    changeAccount(address) {
      account = address;
      for (const listener of listeners) listener([address]);
    },
    accountsDelayMs: 0,
  };
  let isConnected = false;
  const provider = {
    on(event: string, listener: (accounts: string[]) => void) {
      if (event === "accountsChanged") listeners.add(listener);
    },
    removeListener(_event: string, listener: (accounts: string[]) => void) {
      listeners.delete(listener);
    },
    async request({ method, params }: { method: string; params?: unknown }): Promise<unknown> {
      if (method === "eth_chainId") return "0x1";
      if (method === "eth_accounts") {
        if (state.accountsDelayMs > 0)
          await new Promise((resolve) => setTimeout(resolve, state.accountsDelayMs));
        return isConnected ? [account] : [];
      }
      if (method === "eth_requestAccounts" || method === "wallet_requestPermissions") {
        isConnected = true;
        return method === "eth_requestAccounts"
          ? [account]
          : [{ caveats: [{ type: "restrictReturnedAccounts", value: [account] }] }];
      }
      if (!["eth_sendTransaction", "personal_sign", "wallet_switchEthereumChain"].includes(method))
        throw Object.assign(new Error(`No ${method}`), { code: 4200 });
      state.prompts.push({ method, params });
      const answer = state.answers.shift();
      if (answer === undefined) return new Promise(() => {});
      if (answer === "reject") throw Object.assign(new Error("User rejected"), { code: 4001 });
      return `0x${"ab".repeat(method === "personal_sign" ? 65 : 32)}`;
    },
  };
  const info = {
    uuid: crypto.randomUUID(),
    name,
    rdns,
    icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>",
  };
  const announce = (): void => {
    const detail = Object.freeze({ info, provider });
    window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail }));
  };
  window.addEventListener("eip6963:requestProvider", announce);
  announce();
  if (!("ethereum" in window))
    Object.defineProperty(window, "ethereum", { value: provider, writable: false });
  window.fakeExtension = state;
}

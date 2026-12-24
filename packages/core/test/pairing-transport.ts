import type { PairingTransport } from "@cropskit/core/pairing";
import { mockWallet, type MockWallet, type MockWalletOptions } from "@cropskit/testing";

export const PAIRING_URI = "wc:7f6e504b@2?relay-protocol=irn&symKey=587d5484";

type Pairing = {
  /** Shows another code, as when the first one is replaced. */
  showUri(uri: string): void;
  approve(): void;
  fail(error: unknown): void;
  signal: AbortSignal;
};

/**
 * A phone reached over a scripted Pairing Transport, with its session kept between page loads.
 * With `"auto"` the user scans and answers at once; with `"manual"` the test drives `pairings`.
 */
export function phone(mode: "auto" | "manual" = "auto", options: MockWalletOptions = {}) {
  const wallet: MockWallet = mockWallet(options);
  const pairings: Pairing[] = [];
  const calls: string[] = [];
  const transport: PairingTransport = {
    id: "phone",
    connect: ({ onUri, signal }) => {
      calls.push("connect");
      return new Promise((resolve, reject) => {
        const approve = (): void => {
          wallet.provider.request({ method: "eth_requestAccounts" }).then(
            () => resolve(wallet.provider),
            (error: unknown) => reject(error),
          );
        };
        pairings.push({ showUri: onUri, approve, fail: reject, signal });
        onUri(PAIRING_URI);
        if (mode === "auto") approve();
      });
    },
    async restore() {
      calls.push("restore");
      const accounts = await wallet.provider.request({ method: "eth_accounts" });
      return accounts.length > 0 ? wallet.provider : null;
    },
    async disconnect() {
      calls.push("disconnect");
      wallet.emitAccountsChanged([]);
    },
  };
  const latest = (): Pairing => {
    const pairing = pairings.at(-1);
    if (!pairing) throw new Error("Nobody started pairing.");
    return pairing;
  };
  return { transport, wallet, calls, latest };
}

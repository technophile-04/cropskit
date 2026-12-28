import type { CreateConnectorFn } from "@wagmi/core";
import { pairingConnector, type PairingTransport } from "@cropskit/core/pairing";
import { type Address, bytesToHex } from "viem";
import { mockWallet } from "./mock-wallet.ts";

export type MockPairingWalletOptions = {
  /** Connector id. Defaults to `"mock-pairing"`. */
  id?: string;
  name?: string;
  icon?: string;
  /** Accounts on the phone. Defaults to the first Hardhat and Anvil account. */
  accounts?: readonly [Address, ...Address[]];
  /** Chain the phone is on, whether or not the app supports it. Defaults to mainnet. */
  chainId?: number;
  /**
   * How long each pairing URI stays valid. Defaults to five minutes. It ends on the next whole second,
   * because that is all a URI can say. With `Infinity` it says nothing, and never expires.
   */
  codeLastsMs?: number;
  /** How long the relay takes to come up with a pairing URI. Defaults to 50 ms. */
  uriDelayMs?: number;
  /** What each pairing URI starts with. Defaults to `"wc"`, which wallets on a real phone open. */
  scheme?: string;
};

/** A Mock Wallet on a phone: pass it to `connectors`, then scan its codes and answer from here. */
export type MockPairingWallet = CreateConnectorFn & {
  /** The latest pairing URI that the app got, or `""` before the first. */
  uri(): string;
  /** The user scans the latest code and approves. Does nothing if no pairing is open. */
  approve(): void;
  /** Ends the latest open pairing with this error, as a phone or a relay would. */
  fail(error: Error): void;
  /** How many pairings the app has started. */
  count(): number;
  /** How many of them still wait for an answer. */
  active(): number;
};

/** The longest that a timer can wait. A longer one goes off at once. */
const MAX_DELAY_MS = 2 ** 31 - 1;

const randomHex = (): string => bytesToHex(crypto.getRandomValues(new Uint8Array(32))).slice(2);

/**
 * A phone behind an in-memory Pairing Transport. Its codes look like WalletConnect's and lead
 * nowhere. Its session lives in the returned value, so it outlives a `createConfig`.
 */
export function mockPairingWallet(options: MockPairingWalletOptions = {}): MockPairingWallet {
  const { id = "mock-pairing", name = "Mock Pairing Wallet", icon, ...rest } = options;
  const { codeLastsMs = 300_000, uriDelayMs = 50, scheme = "wc", ...account } = rest;
  const phone = mockWallet(account);
  const { provider } = phone;
  const open = new Set<Pick<MockPairingWallet, "approve" | "fail">>();
  const latest = () => Array.from(open).at(-1);
  let uri = "";
  let count = 0;

  /** The phone as one page reaches it. */
  function createTransport(): PairingTransport {
    /** Of the pairing that this page got its session from. Aborts once the page lets go of it. */
    let paired: AbortSignal | undefined;
    return {
      id,
      connect: ({ onUri, signal }) =>
        new Promise((resolve, reject) => {
          const expiresAt = Math.ceil((Date.now() + codeLastsMs) / 1_000) * 1_000;
          const expiry = Number.isFinite(expiresAt) ? `expiryTimestamp=${expiresAt / 1_000}&` : "";
          const code = `${scheme}:${randomHex()}@2?${expiry}relay-protocol=irn&symKey=${randomHex()}`;
          count += 1;

          const close = (): void => {
            open.delete(pairing);
            clearTimeout(showing);
            clearTimeout(expiring);
            signal.removeEventListener("abort", onAbort);
          };
          const pairing = {
            approve() {
              // Timers run late in a busy page.
              if (Date.now() >= expiresAt) {
                expire();
                return;
              }
              close();
              paired = signal;
              provider
                .request({ method: "eth_requestAccounts" })
                .then(() => resolve(provider), reject);
            },
            fail(error: unknown) {
              close();
              reject(error);
            },
          };
          const expire = (): void =>
            pairing.fail(new DOMException("The pairing code expired.", "TimeoutError"));
          // Not after an approval: the connector then turns the session down by itself.
          const onAbort = (): void => pairing.fail(signal.reason);
          const show = (): void => {
            uri = code;
            onUri(code);
          };

          open.add(pairing);
          signal.addEventListener("abort", onAbort);
          const wait = expiresAt - Date.now();
          const expiring = wait <= MAX_DELAY_MS ? setTimeout(expire, wait) : undefined;
          const showing = uriDelayMs > 0 ? setTimeout(show, uriDelayMs) : undefined;
          if (uriDelayMs <= 0) show();
        }),
      async restore() {
        const shared = await provider.request({ method: "eth_accounts" });
        return shared.length > 0 ? provider : null;
      },
      async disconnect() {
        // For an earlier pairing, called off while it was approved. The phone has moved on.
        if (paired && !paired.aborted) return;
        phone.emitAccountsChanged([]);
      },
    };
  }

  const connector: CreateConnectorFn = (config) =>
    pairingConnector({ name, ...(icon !== undefined && { icon }), transport: createTransport() })(
      config,
    );

  return Object.assign(connector, {
    uri: () => uri,
    approve: () => latest()?.approve(),
    fail: (error: Error) => latest()?.fail(error),
    count: () => count,
    active: () => open.size,
  });
}

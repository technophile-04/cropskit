import type { CreateConnectorFn } from "@wagmi/core";
import { pairingConnector } from "@cropskit/core/pairing";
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
  /** How long each pairing URI stays valid. Defaults to five minutes. */
  codeLastsMs?: number;
  /** How long the relay takes to come up with a pairing URI. Defaults to 50 ms. */
  uriDelayMs?: number;
};

/** A Mock Wallet on a phone: pass it to `connectors`, then scan its codes and answer from here. */
export type MockPairingWallet = CreateConnectorFn & {
  /** The latest pairing URI, or `""` before the first. */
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

const randomHex = (): string => bytesToHex(crypto.getRandomValues(new Uint8Array(32))).slice(2);

/**
 * A phone behind an in-memory Pairing Transport. Its codes look like WalletConnect's and lead
 * nowhere. Its session lives in the returned value, so it outlives a `createConfig`.
 */
export function mockPairingWallet(options: MockPairingWalletOptions = {}): MockPairingWallet {
  const { id = "mock-pairing", name = "Mock Pairing Wallet", icon, ...rest } = options;
  const { codeLastsMs = 300_000, uriDelayMs = 50, ...account } = rest;
  const phone = mockWallet(account);
  const { provider } = phone;
  const open = new Set<Pick<MockPairingWallet, "approve" | "fail">>();
  const latest = () => Array.from(open).at(-1);
  let uri = "";
  let count = 0;

  const connector: CreateConnectorFn = pairingConnector({
    name,
    ...(icon !== undefined && { icon }),
    transport: {
      id,
      connect: ({ onUri, signal }) =>
        new Promise((resolve, reject) => {
          const expiry = Math.floor((Date.now() + codeLastsMs) / 1_000);
          const code = `wc:${randomHex()}@2?expiryTimestamp=${expiry}&relay-protocol=irn&symKey=${randomHex()}`;
          uri = code;
          count += 1;

          const close = (): void => {
            open.delete(pairing);
            clearTimeout(showing);
            clearTimeout(expiring);
          };
          const pairing = {
            approve() {
              close();
              provider
                .request({ method: "eth_requestAccounts" })
                .then(() => resolve(provider), reject);
            },
            fail(error: unknown) {
              close();
              reject(error);
            },
          };
          open.add(pairing);
          signal.addEventListener("abort", () => pairing.fail(signal.reason), { once: true });
          const expiring = setTimeout(
            () => pairing.fail(new DOMException("The pairing code expired.", "TimeoutError")),
            codeLastsMs,
          );
          const showing = uriDelayMs > 0 ? setTimeout(() => onUri(code), uriDelayMs) : undefined;
          if (uriDelayMs <= 0) onUri(code);
        }),
      async restore() {
        const shared = await provider.request({ method: "eth_accounts" });
        return shared.length > 0 ? provider : null;
      },
      disconnect: async () => phone.emitAccountsChanged([]),
    },
  });

  return Object.assign(connector, {
    uri: () => uri,
    approve: () => latest()?.approve(),
    fail: (error: Error) => latest()?.fail(error),
    count: () => count,
    active: () => open.size,
  });
}

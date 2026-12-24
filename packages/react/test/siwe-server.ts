import { type SiweAdapter, verifySiwePayload } from "@cropskit/core/siwe";
import { type Address, createPublicClient, custom, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { mainnet, sepolia } from "viem/chains";
import { vi } from "vite-plus/test";

// The first two Hardhat accounts.
const accounts = [
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
] as const;
const [alice, bob] = accounts.map((key) => privateKeyToAccount(key));
if (!alice || !bob) throw new Error("There are two accounts.");
export const ALICE: Address = alice.address;
export const BOB: Address = bob.address;

/** Signs as the account's owner would. */
export function sign(message: string, address: Address): Promise<Hex> {
  const account = address.toLowerCase() === BOB.toLowerCase() ? bob : alice;
  if (!account) throw new Error("There are two accounts.");
  return account.signMessage({ message });
}

const clients = [mainnet, sepolia].map((chain) =>
  createPublicClient({
    chain,
    transport: custom({ request: () => Promise.reject(new Error("offline")) }, { retryCount: 0 }),
  }),
);

/** An app's server with one browser as its visitor. It keeps the nonce and the session. */
export function siweServer() {
  let nonce: string | undefined;
  let issued = 0;
  /** Whose session the browser has. */
  let session: string | undefined;
  return {
    get session() {
      return session;
    },
    set session(owner) {
      session = owner;
    },
    getNonce: vi.fn<SiweAdapter["getNonce"]>(async () => {
      issued += 1;
      nonce = `nonce${String(issued).padStart(8, "0")}`;
      return nonce;
    }),
    verify: vi.fn<SiweAdapter["verify"]>(async ({ message, signature }) => {
      const expected = nonce;
      nonce = undefined;
      const domain = window.location.host;
      const answer = await verifySiwePayload(clients, {
        message,
        signature,
        domain,
        nonce: expected,
      });
      if (answer.valid) session = answer.address;
      return answer.valid;
    }),
    signOut: vi.fn(async () => {
      session = undefined;
    }),
    getSession: vi.fn<NonNullable<SiweAdapter["getSession"]>>(async () =>
      session === undefined ? null : { address: session },
    ),
  };
}

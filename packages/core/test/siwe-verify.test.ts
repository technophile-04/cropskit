import { verifySiwePayload } from "@cropskit/core/siwe";
import { createPublicClient, custom, hashMessage, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base, mainnet } from "viem/chains";
import { createSiweMessage } from "viem/siwe";
import { describe, expect, test, vi } from "vite-plus/test";
import { COUNTERFACTUAL } from "./counterfactual.ts";

// The first two Hardhat accounts.
const alice = privateKeyToAccount(
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
);
const bob = privateKeyToAccount(
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
);
const NONCE = "abcdef1234567890";
const expected = { domain: "app.example", nonce: NONCE };

const messageOf = (fields: Partial<Parameters<typeof createSiweMessage>[0]> = {}) =>
  createSiweMessage({
    address: alice.address,
    chainId: mainnet.id,
    domain: "app.example",
    nonce: NONCE,
    uri: "https://app.example",
    version: "1",
    ...fields,
  });
async function signedBy(account: typeof alice, fields?: Parameters<typeof messageOf>[0]) {
  const message = messageOf(fields);
  return { message, signature: await account.signMessage({ message }) };
}

/** A node that nobody should ask. */
const offline = (chain: typeof mainnet | typeof base) =>
  createPublicClient({
    chain,
    transport: custom(
      { request: () => Promise.reject(new Error("The node was asked.")) },
      { retryCount: 0 },
    ),
  });

type Accepted = { address: string; message: string; signature: Hex };

/**
 * A node of a chain with one smart account. It answers the ERC-6492 validator the way Base's node did
 * for `COUNTERFACTUAL`: `0x01` for the exact address, hash and signature, and `0x00` otherwise.
 */
const nodeWith = (chain: typeof mainnet | typeof base, accepted: Accepted) =>
  createPublicClient({
    chain,
    transport: custom({
      async request({ method, params }: { method: string; params: [{ data: Hex }] }) {
        if (method !== "eth_call") throw new Error(`Unexpected ${method}`);
        const [{ data }] = params;
        const isAccepted = [accepted.address, hashMessage(accepted.message), accepted.signature]
          .map((part) => part.slice(2).toLowerCase())
          .every((part) => data.toLowerCase().includes(part));
        return isAccepted ? "0x01" : "0x00";
      },
    }),
  });

describe("verifySiwePayload", () => {
  test("accepts an EOA's sign-in without asking a node", async () => {
    const request = vi.fn(() => Promise.reject(new Error("offline")));
    const client = createPublicClient({ chain: mainnet, transport: custom({ request }) });
    expect(await verifySiwePayload([client], { ...(await signedBy(alice)), ...expected })).toEqual({
      valid: true,
      address: alice.address,
      chainId: 1,
    });
    expect(request).not.toHaveBeenCalled();
  });

  test("accepts a smart wallet that was never deployed (ERC-6492)", async () => {
    const node = nodeWith(base, COUNTERFACTUAL);
    expect(await verifySiwePayload([node], { ...COUNTERFACTUAL, ...expected })).toEqual({
      valid: true,
      address: COUNTERFACTUAL.address,
      chainId: 8453,
    });
  });

  test("accepts a deployed smart wallet (ERC-1271), and asks the chain it signed for", async () => {
    // A Safe, say, that approves what Bob signs.
    const address = "0x5aFE3855358E112B5647B952709E6165e1c1eEEe";
    const payload = await signedBy(bob, { address, chainId: base.id });
    const clients = [offline(mainnet), nodeWith(base, { address, ...payload })];
    expect(await verifySiwePayload(clients, { ...payload, ...expected })).toEqual({
      valid: true,
      address,
      chainId: 8453,
    });
  });

  test.each([
    ["evil.example", "app.example"],
    ["app.example:3000", "app.example"],
    ["sub.app.example", "app.example"],
    ["app.example", "app.example.evil.example"],
    ["app.example", ""],
  ])("refuses a message signed for %s when the host is %s", async (domain, host) => {
    const payload = await signedBy(alice, { domain });
    expect(
      await verifySiwePayload([offline(mainnet)], { ...payload, nonce: NONCE, domain: host }),
    ).toEqual({ valid: false, reason: "wrong-domain" });
  });

  test.each(["0987654321fedcba", "", undefined])(
    "refuses a nonce that is not the one the server kept: %s",
    async (nonce) => {
      const payload = { ...(await signedBy(alice)), domain: "app.example", nonce };
      expect(await verifySiwePayload([offline(mainnet)], payload)).toEqual({
        valid: false,
        reason: "wrong-nonce",
      });
    },
  );

  test("refuses a chain the server has no client for", async () => {
    const payload = await signedBy(alice, { chainId: 10 });
    expect(await verifySiwePayload([offline(mainnet)], { ...payload, ...expected })).toEqual({
      valid: false,
      reason: "wrong-chain",
    });
  });

  test.each([
    ["has expired", { expirationTime: new Date("2026-01-01T00:00:00Z") }],
    ["is not valid yet", { notBefore: new Date("2026-03-01T00:00:00Z") }],
  ])("refuses a message that %s", async (_, fields) => {
    const payload = await signedBy(alice, fields);
    const time = new Date("2026-02-01T00:00:00Z");
    expect(await verifySiwePayload([offline(mainnet)], { ...payload, ...expected, time })).toEqual({
      valid: false,
      reason: "outside-validity",
    });
  });

  test("refuses a signature of someone else", async () => {
    const { message } = await signedBy(alice);
    const { signature } = await signedBy(bob);
    const node = nodeWith(mainnet, { address: bob.address, message, signature });
    expect(await verifySiwePayload([node], { message, signature, ...expected })).toEqual({
      valid: false,
      reason: "bad-signature",
    });
  });

  test("refuses a counterfactual signature for another message", async () => {
    const node = nodeWith(base, COUNTERFACTUAL);
    const message = COUNTERFACTUAL.message.replace("https://app.example", "https://app.example/x");
    expect(await verifySiwePayload([node], { ...COUNTERFACTUAL, message, ...expected })).toEqual({
      valid: false,
      reason: "bad-signature",
    });
  });

  test.each([
    ["no message", { message: "", signature: "0x12" }],
    ["text around a message", { message: `${messageOf()}\nand more`, signature: "0x12" }],
    ["a message without a nonce", { message: messageOf().replace(/\nNonce.*/, "") }],
    ["half a message", { message: messageOf().split("\n\nURI")[0], signature: "0x12" }],
    ["a signature that is not hex", { message: messageOf(), signature: "please" }],
    ["fields of the wrong type", { message: 7, signature: null }],
    ["nothing", {}],
  ])("refuses %s, without throwing", async (_, body) => {
    // What a server gets from `request.json()`.
    const payload = JSON.parse(JSON.stringify(body));
    expect(await verifySiwePayload([offline(mainnet)], { ...payload, ...expected })).toMatchObject({
      valid: false,
    });
  });
});

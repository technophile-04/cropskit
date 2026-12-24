import { betterAuthSiweAdapter } from "@cropskit/core/siwe";
import { privateKeyToAccount } from "viem/accounts";
import { mainnet } from "viem/chains";
import { createSiweMessage } from "viem/siwe";
import { expect, test } from "vite-plus/test";
import { betterAuthApp, ORIGIN } from "./better-auth-server.ts";

const alice = privateKeyToAccount(
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
);
const BOB = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const { signal } = new AbortController();
const params = { address: alice.address, chainId: mainnet.id, signal };

const app = () => betterAuthApp("app.example").adapter;

async function sign(nonce: string, domain = "app.example") {
  const message = createSiweMessage({
    address: alice.address,
    chainId: mainnet.id,
    domain,
    nonce,
    uri: ORIGIN,
    version: "1",
  });
  return { ...params, message, signature: await alice.signMessage({ message }) };
}

test("signs in, finds the session again, and signs out", async () => {
  const adapter = app();
  expect(await adapter.getSession?.(params)).toBeNull();
  const payload = await sign(await adapter.getNonce(params));
  expect(await adapter.verify(payload)).toBe(true);
  expect(await adapter.getSession?.(params)).toEqual({ address: alice.address });
  await adapter.signOut?.();
  expect(await adapter.getSession?.(params)).toBeNull();
});

test("says whose session it is, also when another wallet asks", async () => {
  const adapter = app();
  await adapter.verify(await sign(await adapter.getNonce(params)));
  expect(await adapter.getSession?.({ ...params, address: BOB })).toEqual({
    address: alice.address,
  });
});

const answer = <Data>(data: Data) => Promise.resolve({ data, error: null });

test("leaves the session of a user without a wallet alone", async () => {
  const adapter = betterAuthSiweAdapter({
    siwe: { nonce: () => answer(null), verify: () => answer(null) },
    signOut: () => answer(null),
    getSession: () => answer({ user: { id: "1" } }),
    listAccounts: () => answer([{ providerId: "github", accountId: "42" }]),
  });
  expect(await adapter.getSession?.(params)).toBeNull();
});

test("rejects with the server's reason, also when a nonce is used twice", async () => {
  const adapter = app();
  const phished = await sign(await adapter.getNonce(params), "evil.example");
  await expect(adapter.verify(phished)).rejects.toThrow(
    /does not match the expected nonce, domain/,
  );
  const payload = await sign(await adapter.getNonce(params));
  expect(await adapter.verify(payload)).toBe(true);
  await expect(adapter.verify(payload)).rejects.toThrow(/Invalid or expired nonce/);
});

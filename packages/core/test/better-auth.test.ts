import { betterAuthSiweAdapter, verifySiwePayload } from "@cropskit/core/siwe";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { createAuthClient } from "better-auth/client";
import { siweClient } from "better-auth/client/plugins";
import { siwe } from "better-auth/plugins";
import { createPublicClient, custom } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { mainnet } from "viem/chains";
import { createSiweMessage, generateSiweNonce } from "viem/siwe";
import { expect, test } from "vite-plus/test";

// Better Auth's own server and browser client, with a cookie jar in between. Only the node is fake,
// and an EOA's sign-in does not need one.

const alice = privateKeyToAccount(
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
);
const BOB = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const ORIGIN = "https://app.example";
const { signal } = new AbortController();
const params = { address: alice.address, chainId: mainnet.id, signal };

function app() {
  const node = createPublicClient({
    chain: mainnet,
    transport: custom({ request: () => Promise.reject(new Error("The node was asked.")) }),
  });
  const auth = betterAuth({
    baseURL: ORIGIN,
    secret: "a secret of at least thirty-two characters",
    database: memoryAdapter({
      user: [],
      session: [],
      account: [],
      verification: [],
      walletAddress: [],
    }),
    plugins: [
      siwe({
        domain: "app.example",
        getNonce: async () => generateSiweNonce(),
        verifyMessage: async ({ message, signature, cacao }) => {
          const domain = "app.example";
          const nonce = cacao?.p.nonce;
          return (await verifySiwePayload([node], { message, signature, domain, nonce })).valid;
        },
      }),
    ],
  });
  const cookies = new Map<string, string>();
  const authClient = createAuthClient({
    baseURL: ORIGIN,
    plugins: [siweClient()],
    fetchOptions: {
      customFetchImpl: async (url, init) => {
        const request = new Request(url, init);
        request.headers.set("origin", ORIGIN);
        request.headers.set("cookie", [...cookies].map((pair) => pair.join("=")).join("; "));
        const response = await auth.handler(request);
        for (const cookie of response.headers.getSetCookie()) {
          const [, name = "", value = ""] = /^([^=]+)=([^;]*)/.exec(cookie) ?? [];
          if (value === "") cookies.delete(name);
          else cookies.set(name, value);
        }
        return response;
      },
    },
  });
  return betterAuthSiweAdapter(authClient);
}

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

test("does not take one wallet's session for another's", async () => {
  const adapter = app();
  await adapter.verify(await sign(await adapter.getNonce(params)));
  expect(await adapter.getSession?.({ ...params, address: BOB })).toBeNull();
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

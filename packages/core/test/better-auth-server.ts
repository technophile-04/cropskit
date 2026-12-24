import { betterAuthSiweAdapter, type SiweAdapter, verifySiwePayload } from "@cropskit/core/siwe";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { createAuthClient } from "better-auth/client";
import { siweClient } from "better-auth/client/plugins";
import { siwe } from "better-auth/plugins";
import { createPublicClient, custom } from "viem";
import { mainnet } from "viem/chains";
import { generateSiweNonce } from "viem/siwe";

export const ORIGIN = "https://app.example";

/**
 * Better Auth's own server and browser client, with a cookie jar in between. Only the node is fake,
 * and an EOA's sign-in does not need one. `domain` is the host that messages have to name.
 */
export function betterAuthApp(domain: string): {
  adapter: SiweAdapter;
  /** What the browser keeps between page loads. */
  cookies: Map<string, string>;
} {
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
        domain,
        getNonce: async () => generateSiweNonce(),
        verifyMessage: async ({ message, signature, cacao }) => {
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
  return { adapter: betterAuthSiweAdapter(authClient), cookies };
}

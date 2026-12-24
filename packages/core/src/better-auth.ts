import type { SiweAdapter } from "./siwe-adapter.ts";

type Answer<Data> = Promise<{ data: Data | null; error: { message?: string | undefined } | null }>;
type Options = { signal: AbortSignal };

/** The parts of a Better Auth client that this uses. It needs the `siweClient` plugin. */
export type BetterAuthSiweClient = {
  siwe: {
    nonce: (body: undefined, options: Options) => Answer<{ nonce: string }>;
    verify: (
      body: { message: string; signature: string },
      options: Options,
    ) => Answer<{ success: boolean }>;
  };
  signOut: () => Answer<unknown>;
  getSession: (input: undefined, options: Options) => Answer<unknown>;
  listAccounts: (
    input: undefined,
    options: Options,
  ) => Answer<{ providerId: string; accountId: string }[]>;
};

/** Better Auth resolves with its errors. */
async function unwrap<Data>(answer: Answer<Data>): Promise<Data | null> {
  const { data, error } = await answer;
  if (error) throw new Error(error.message ?? "Better Auth refused.", { cause: error });
  return data;
}

/**
 * Signs in through Better Auth 1.7 or later. Pass it the client made by `createAuthClient` with the
 * `siweClient` plugin. On the server, call `verifySiwePayload` in `verifyMessage` of the `siwe` plugin.
 *
 * Older versions want the address together with the nonce, and 1.7 refuses it.
 */
export function betterAuthSiweAdapter(authClient: BetterAuthSiweClient): SiweAdapter {
  return {
    async getNonce({ signal }) {
      const data = await unwrap(authClient.siwe.nonce(undefined, { signal }));
      return data?.nonce ?? "";
    },
    async verify({ message, signature, signal }) {
      const data = await unwrap(authClient.siwe.verify({ message, signature }, { signal }));
      return data?.success ?? false;
    },
    signOut: () => unwrap(authClient.signOut()),
    async getSession({ address, signal }) {
      if (!(await unwrap(authClient.getSession(undefined, { signal })))) return null;
      // A session names its user, whose wallets are accounts called `<address>:<chain id>`.
      const accounts = await unwrap(authClient.listAccounts(undefined, { signal }));
      const owners = (accounts ?? [])
        .filter(({ providerId }) => providerId === "siwe")
        .map(({ accountId }) => accountId.split(":")[0] ?? "");
      const own = owners.find((owner) => owner.toLowerCase() === address.toLowerCase());
      // Somebody else's wallet has to be named too, or their session would outlast them.
      const owner = own ?? owners[0];
      return owner ? { address: owner } : null;
    },
  };
}

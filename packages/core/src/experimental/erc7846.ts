/**
 * Connecting with capabilities, ERC-7846. It is a draft: this entry point can change or go away in
 * any release. To connect and sign in at once, use `useSiwe` in `@cropskit/react/siwe`.
 */
import type { Connector } from "@wagmi/core";
import { type Address, getAddress } from "viem";
import { CropsKitError, normalizeError } from "../errors.ts";

export type WalletConnectResult =
  | {
      status: "connected";
      /** Each account, with what the wallet granted for it by capability name. */
      accounts: readonly { address: Address; capabilities: { readonly [name: string]: unknown } }[];
    }
  /** The wallet does not know the method. It asked the user nothing, so connect as usual. */
  | { status: "unsupported" };

type Provider = { request: (request: { method: string; params: unknown }) => Promise<unknown> };
type Response = {
  accounts: readonly { address: string; capabilities?: Record<string, unknown> }[];
};

/**
 * Asks a wallet to connect and to grant capabilities in one prompt (ERC-7846 `wallet_connect`).
 * Rejects with a `CropsKitError` when the user declines.
 *
 * `wagmi` does not hear about it. Call its `connect` afterwards, which does not ask the user again,
 * because the wallet knows the site by then.
 */
export async function walletConnectWithCapabilities(
  connector: Connector,
  /** By name, such as `{ signInWithEthereum: { nonce, chainId: "0x1" } }`. */
  capabilities: { readonly [name: string]: unknown },
): Promise<WalletConnectResult> {
  try {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `wagmi` leaves the provider unknown.
    const provider = (await connector.getProvider()) as Provider | undefined;
    if (!provider) throw new CropsKitError("E_PROVIDER_UNAVAILABLE");
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the result that ERC-7846 defines.
    const { accounts } = (await provider.request({
      method: "wallet_connect",
      params: [{ version: "1", capabilities }],
    })) as Response;
    return {
      status: "connected",
      accounts: accounts.map((account) => ({
        address: getAddress(account.address),
        capabilities: account.capabilities ?? {},
      })),
    };
  } catch (cause) {
    const error = normalizeError(cause);
    if (error.code === "E_METHOD_UNSUPPORTED") return { status: "unsupported" };
    throw error;
  }
}

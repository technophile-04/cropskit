import { CropsKitError, normalizeError } from "@cropskit/core/config";
import { viemClientToEip1193 } from "@cropskit/core/session";
import {
  type Address,
  type Client,
  type EIP1193Provider,
  type Hex,
  isAddressEqual,
  numberToHex,
  UnauthorizedProviderError,
  UnsupportedChainIdError,
  UnsupportedProviderMethodError,
} from "viem";
import type { Batches, SendCallsRequest } from "./batches.ts";
import { connectLocalNode } from "./local-node.ts";

export type Account = {
  address: Address;
  chainIds: readonly number[];
  /** Whether the node signs for it. Otherwise the clients do, with a private key. */
  impersonated: boolean;
  /** The account on one of `chainIds`. Rejects for any other chain. */
  clientOn(chainId: number): Promise<Client>;
};

/** Has the chain's node accept transactions from an account that nobody has the key of. */
export async function impersonate(client: Client, address: Address): Promise<void> {
  try {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- viem types the methods it knows.
    const node = await connectLocalNode((request) => client.request(request as never));
    await node.impersonate(address);
  } catch (cause) {
    const error = normalizeError(cause);
    throw error.code === "E_INTERNAL"
      ? new CropsKitError("E_PROVIDER_UNAVAILABLE", { cause })
      : error;
  }
}

/** The Dev Wallet as apps see it: an EIP-1193 provider that approves every request. */
export async function createProvider(
  account: Account,
  {
    chainId,
    batches,
    onChain,
  }: {
    chainId: number;
    batches: Batches;
    /** Called when the wallet moves to another chain. */
    onChain: (chainId: number) => Promise<void>;
  },
): Promise<EIP1193Provider> {
  const { address, chainIds, impersonated } = account;
  let current = await account.clientOn(chainId);
  /** Has the node accept what the account sends. Each time, because a node that restarts forgets it. */
  const unlock = async (client: Client): Promise<void> => {
    if (impersonated) await impersonate(client, address);
  };
  const provider = viemClientToEip1193(current, {
    async onSwitchChain(next) {
      const client = await account.clientOn(next);
      await unlock(client);
      await onChain(next);
      current = client;
      return client;
    },
  });
  const assertOwn = (asked: Address | undefined): void => {
    if (asked && !isAddressEqual(asked, address))
      throw new UnauthorizedProviderError(new Error(`This wallet is ${address}.`));
  };

  const answers: Record<string, (first: never, second: never) => unknown> = {
    eth_accounts: () => [address],
    eth_requestAccounts: () => [address],
    eth_chainId: () => numberToHex(current.chain?.id ?? chainId),
    wallet_getCapabilities(asker: Address | undefined, asked: readonly Hex[] | undefined) {
      assertOwn(asker);
      const ids = chainIds.filter((id) => asked?.some((hex) => Number(hex) === id) ?? true);
      return Object.fromEntries(
        ids.map((id) => [numberToHex(id), { atomic: { status: "unsupported" } }]),
      );
    },
    async wallet_sendCalls(request: SendCallsRequest) {
      assertOwn(request.from);
      const client = await account.clientOn(Number(request.chainId)).catch((cause: Error) => {
        throw new UnsupportedChainIdError(cause);
      });
      await unlock(client);
      return batches.send(client, address, request);
    },
    wallet_getCallsStatus: (id: string) => batches.statusOf(id),
  };
  const { request } = provider;
  async function answer(args: { method: string; params?: unknown }): Promise<unknown> {
    const params: unknown = args.params;
    const known = answers[args.method];
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the params depend on the method.
    if (known) return known(...((Array.isArray(params) ? params : []) as [never, never]));
    // Not before, so that a page that only restores the session asks the node nothing.
    if (args.method === "eth_sendTransaction") await unlock(current);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- viem types `request` per method.
    const work = request(args as never);
    if (!impersonated || !/^(personal_|eth_)sign/.test(args.method)) return work;
    return work.catch((cause: unknown) => {
      const reason = `${address} is impersonated, so it can send transactions, but the node has no key to sign messages with.`;
      throw new UnsupportedProviderMethodError(new Error(reason, { cause }), {
        method: args.method,
      });
    });
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- as above.
  return Object.assign(provider, { request: answer as unknown as EIP1193Provider["request"] });
}

import {
  type AccessList,
  type Address,
  type Client,
  type EIP1193Provider,
  type Hex,
  numberToHex,
  type RpcAuthorization,
  type SendTransactionParameters,
  SwitchChainError,
  UnsupportedProviderMethodError,
} from "viem";
import { getChainId, sendTransaction, signMessage, signTypedData } from "viem/actions";

export type ViemClientToEip1193Options = {
  /**
   * The same account on another chain. `wallet_switchEthereumChain` calls it, and it should reject
   * when the vendor does not support the chain. Without it the vendor gets the request itself.
   */
  onSwitchChain?: (chainId: number) => Promise<Client>;
};

type Listener = (payload: unknown) => void;

const AMOUNTS = ["gas", "gasPrice", "maxFeePerGas", "maxPriorityFeePerGas", "value"] as const;

/** A transaction as JSON-RPC writes it, with every number as hex. */
type RpcTransaction = Partial<
  Record<(typeof AMOUNTS)[number] | "data" | "input" | "nonce", Hex>
> & {
  to?: Address | null;
  accessList?: AccessList;
  authorizationList?: readonly RpcAuthorization[];
};

function fromRpc(tx: RpcTransaction): Partial<SendTransactionParameters> {
  const amounts = AMOUNTS.flatMap((key) => (tx[key] ? [[key, BigInt(tx[key])] as const] : []));
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- viem splits transactions into types that may not mix fees, and checks that itself.
  return {
    to: tx.to,
    data: tx.data ?? tx.input,
    ...Object.fromEntries(amounts),
    ...(tx.nonce && { nonce: Number(tx.nonce) }),
    ...(tx.accessList && { accessList: tx.accessList }),
    ...(tx.authorizationList && {
      authorizationList: tx.authorizationList.map(({ chainId, nonce, yParity, ...signed }) => ({
        ...signed,
        chainId: Number(chainId),
        nonce: Number(nonce),
        yParity: Number(yParity),
      })),
    }),
  };
}

/**
 * Presents a `viem` client of one account as an EIP-1193 provider, for vendors that offer the former
 * and not the latter.
 *
 * With a `json-rpc` account the client's own transport signs, so requests go to it unchanged. With a
 * `local` account, `viem` signs, and requests for it are translated to `viem` actions.
 */
export function viemClientToEip1193(
  client: Client,
  { onSwitchChain }: ViemClientToEip1193Options = {},
): EIP1193Provider {
  let current = client;
  const listeners = new Map<string, Set<Listener>>();

  async function switchTo(chainId: number): Promise<null> {
    if (chainId === current.chain?.id) return null;
    if (!onSwitchChain) throw new SwitchChainError(new Error("This account has a single chain."));
    current = await onSwitchChain(chainId);
    for (const listener of Array.from(listeners.get("chainChanged") ?? []))
      listener(numberToHex(chainId));
    return null;
  }

  async function request({ method, params }: { method: string; params?: unknown }) {
    const { account } = current;
    const isLocal = account?.type === "local";
    const [first, second] = Array.isArray(params) ? params : [];
    if (method === "wallet_switchEthereumChain" && (isLocal || onSwitchChain))
      return switchTo(Number(first.chainId));
    if (!isLocal) return forward(method, params);

    switch (method) {
      case "eth_accounts":
      case "eth_requestAccounts":
        return [account.address];
      case "eth_chainId":
        return numberToHex(current.chain?.id ?? (await getChainId(current)));
      case "personal_sign":
        return signMessage(current, { account, message: { raw: first } });
      case "eth_signTypedData_v4": {
        const typedData = typeof second === "string" ? JSON.parse(second) : second;
        return signTypedData(current, { account, ...typedData });
      }
      case "eth_sendTransaction":
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- as in `fromRpc`.
        return sendTransaction(current, {
          account,
          ...fromRpc(first),
        } as SendTransactionParameters);
    }
    // The rest of these need a wallet, and the chain's RPC node behind the client is not one.
    if (/^(wallet_|eth_sign|personal_)/.test(method))
      throw new UnsupportedProviderMethodError(new Error(`${method} is not supported.`), {
        method,
      });
    return forward(method, params);
  }

  const forward = (method: string, params: unknown): Promise<unknown> =>
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- viem types requests per method; this passes any of them on.
    current.request({ method, params } as never);

  const provider = {
    request,
    on(event: string, listener: Listener): void {
      listeners.set(event, (listeners.get(event) ?? new Set()).add(listener));
    },
    removeListener(event: string, listener: Listener): void {
      listeners.get(event)?.delete(listener);
    },
  };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- viem types `request` per method; this one function answers them all.
  return provider as unknown as EIP1193Provider;
}

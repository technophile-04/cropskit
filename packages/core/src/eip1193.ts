/** What every connector that is handed an EIP-1193 provider does with it. */
import { ChainNotConfiguredError, type CreateConnectorFn } from "@wagmi/core";
import {
  type Address,
  type Chain,
  type EIP1193Provider,
  getAddress,
  numberToHex,
  SwitchChainError,
  UserRejectedRequestError,
} from "viem";

type Connector = ReturnType<CreateConnectorFn>;
type SwitchChainOptions = Parameters<NonNullable<Connector["switchChain"]>>[0];

/** Wallets often throw bare `{ code, message }` objects. */
export const codeOf = (error: unknown): unknown =>
  typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
export const toError = (error: unknown): Error =>
  error instanceof Error ? error : new Error("The wallet refused.", { cause: error });

export async function accountsOf(provider: EIP1193Provider): Promise<readonly Address[]> {
  return (await provider.request({ method: "eth_accounts" })).map((a) => getAddress(a));
}

export async function chainIdOf(provider: EIP1193Provider): Promise<number> {
  return Number(await provider.request({ method: "eth_chainId" }));
}

/** Finishes a connector's `connect`: moves the wallet to the wanted chain, then reports its state. */
export async function connected(
  provider: EIP1193Provider,
  accounts: readonly Address[],
  chains: readonly Chain[],
  { chainId, withCapabilities }: { chainId?: number | undefined; withCapabilities?: unknown },
): Promise<{ accounts: never; chainId: number }> {
  // The wallet is connected either way, and the app can offer to switch again.
  if (chainId !== undefined && chainId !== (await chainIdOf(provider)))
    await switchChain(provider, chains, { chainId }).catch(() => undefined);
  return {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- wagmi's own connectors cast here: the type depends on `withCapabilities`.
    accounts: (withCapabilities
      ? accounts.map((address) => ({ address, capabilities: {} }))
      : accounts) as never,
    chainId: await chainIdOf(provider),
  };
}

/** Switches the wallet to one of the app's chains, adding it to the wallet first if need be. */
export async function switchChain(
  provider: EIP1193Provider,
  chains: readonly Chain[],
  { chainId, addEthereumChainParameter: custom = {} }: SwitchChainOptions,
): Promise<Chain> {
  const chain = chains.find(({ id }) => id === chainId);
  if (!chain) throw new SwitchChainError(new ChainNotConfiguredError());
  const target = { chainId: numberToHex(chainId) };
  const switchTo = () =>
    provider.request({ method: "wallet_switchEthereumChain", params: [target] });
  const addAndSwitch = async (): Promise<void> => {
    const explorer = chain.blockExplorers?.default.url;
    const {
      chainName = chain.name,
      nativeCurrency = chain.nativeCurrency,
      rpcUrls = chain.rpcUrls.default.http,
      blockExplorerUrls = explorer ? [explorer] : undefined,
      iconUrls,
    } = custom;
    const added = { ...target, chainName, nativeCurrency, rpcUrls, blockExplorerUrls, iconUrls };
    await provider.request({ method: "wallet_addEthereumChain", params: [added] });
    // EIP-3085 leaves it to the wallet whether adding a chain also switches to it.
    if ((await chainIdOf(provider)) !== chainId) await switchTo();
  };
  try {
    await switchTo().catch((error: unknown) => {
      // EIP-3326: the wallet does not know this chain.
      if (codeOf(error) !== SwitchChainError.code) throw error;
      return addAndSwitch();
    });
  } catch (error) {
    const isDeclined = codeOf(error) === UserRejectedRequestError.code;
    throw new (isDeclined ? UserRejectedRequestError : SwitchChainError)(toError(error));
  }
  return chain;
}

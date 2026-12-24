/**
 * The assets a wallet knows about, ERC-7811. It is a draft: this entry point can change or go away in
 * any release.
 */
import { type Config, getConnectorClient } from "@wagmi/core";
import { type Address, type Hex, numberToHex } from "viem";
import { EXPIRED, withDeadline } from "../deadline.ts";
import { CropsKitError, normalizeError } from "../errors.ts";
import { type CapabilityScope, resolveScope } from "../merged-capabilities.ts";

/** One asset to ask about. `type` is `"native"`, `"erc20"`, `"erc721"`, or one from another ERC. */
export type AssetId = { chainId: number; address: Address | "native"; type: string };

/**
 * Which assets to ask about. A wallet with no filter tells everything the user owns, so ask for as
 * little as the feature needs: the exact assets if you know them.
 */
export type AssetFilter =
  | { assets: readonly AssetId[] }
  | {
      assets?: never;
      /** Defaults to the chain that the wallet is on. */
      chainIds?: readonly number[];
      /** Such as `["native", "erc20"]`. Defaults to every type. */
      types?: readonly string[];
    };

export type WalletAsset = {
  chainId: number;
  /** In the smallest unit. It can include what the wallet could move here from elsewhere. */
  balance: bigint;
} & (
  | { type: "native"; address: "native" }
  | {
      type: "erc20";
      address: Address;
      metadata: { name: string; symbol: string; decimals: number };
    }
  | {
      type: "erc721";
      address: Address;
      metadata: { name: string; symbol: string; tokenId: Hex; tokenURI?: string };
    }
  /** A type from another ERC, or one of the above without the metadata it should have. */
  | { type: "other"; reportedType: string; address: Address | "native"; metadata: unknown }
);

type Reported = { address: Address | "native"; balance: Hex; type: string; metadata?: unknown };
type GetAssets = {
  Method: "wallet_getAssets";
  Parameters: [object];
  ReturnType: Record<Hex, Reported[]>;
};

/** Silent for the user, but the wallet may have to ask its own servers. */
const DEADLINE_MS = 15_000;

/** The fields that each well-known type must have. */
const METADATA: Record<"erc20" | "erc721", Record<string, string>> = {
  erc20: { name: "string", symbol: "string", decimals: "number" },
  erc721: { name: "string", symbol: "string", tokenId: "string" },
};

function toAsset(chainId: number, { address, balance, type, metadata }: Reported): WalletAsset {
  const common = { chainId, balance: BigInt(balance) };
  // The ERC's own examples say both `erc20` and `ERC20`.
  const known = type.toLowerCase();
  if (known === "native") return { ...common, type: "native", address: "native" };
  if (known === "erc20" || known === "erc721") {
    const fields: Record<string, unknown> = Object(metadata);
    if (Object.entries(METADATA[known]).every(([name, kind]) => typeof fields[name] === kind))
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- just checked.
      return { ...common, type: known, address, metadata: fields } as WalletAsset;
  }
  return { ...common, type: "other", reportedType: type, address, metadata };
}

function toRequest(filter: AssetFilter, chainIds: readonly number[]): object {
  if (!filter.assets)
    return {
      chainFilter: chainIds.map((id) => numberToHex(id)),
      ...(filter.types && { assetTypeFilter: filter.types }),
    };
  const assetFilter: Record<Hex, object[]> = {};
  for (const { chainId, address, type } of filter.assets)
    (assetFilter[numberToHex(chainId)] ??= []).push({ address, type });
  return { assetFilter };
}

/**
 * Asks the wallet what the user owns (ERC-7811 `wallet_getAssets`). It can know more than the chain
 * does, such as what the user could spend here from another chain. Within a chain, the assets come in
 * the wallet's order, usually the most valuable first.
 *
 * Rejects with a `CropsKitError`. On `E_METHOD_UNSUPPORTED`, read the balances from the chain.
 */
export async function getWalletAssets(
  config: Config,
  { account, connector, ...filter }: Omit<CapabilityScope, "chainId"> & AssetFilter = {},
): Promise<WalletAsset[]> {
  const ask = async (): Promise<WalletAsset[]> => {
    const scope = resolveScope(config, {
      ...(account && { account }),
      ...(connector && { connector }),
    });
    const chainIds = filter.assets
      ? filter.assets.map(({ chainId }) => chainId)
      : (filter.chainIds ?? [scope.chainId]);
    const client = await getConnectorClient(config, {
      account: scope.account,
      connector: scope.connector,
      assertChainId: false,
    });
    const byChain = await client.request<GetAssets>({
      method: "wallet_getAssets",
      params: [{ account: scope.account, ...toRequest(filter, chainIds) }],
    });
    return (
      Object.entries(byChain)
        .map(([chain, assets]) => ({ chainId: Number(chain), assets }))
        // Some wallets ignore the filter, or add a total of all chains under `"0x0"`.
        .filter(({ chainId }) => chainIds.includes(chainId))
        .flatMap(({ chainId, assets }) => assets.map((asset) => toAsset(chainId, asset)))
    );
  };
  try {
    const answer = await withDeadline(ask(), { deadlineMs: DEADLINE_MS });
    if (answer === EXPIRED) throw new CropsKitError("E_CONNECT_TIMEOUT");
    return answer;
  } catch (error) {
    throw normalizeError(error);
  }
}

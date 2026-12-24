import type { Config, Connector } from "@wagmi/core";
import type { Address, Chain } from "viem";

/** Wallet State: what the user's connection looks like right now. */
export type WalletState =
  | { status: "loading" }
  | { status: "disconnected" }
  | { status: "connected"; address: Address; connector: Connector; chain: Chain }
  | { status: "unsupported-chain"; address: Address; connector: Connector; chainId: number };

/**
 * Whether this connector can be called. `wagmi` stores only a connector's id and name, so until a
 * session is restored its connection holds a placeholder without methods.
 */
export function isLive(connector: Connector): boolean {
  return typeof connector.connect === "function";
}

/**
 * Derives the Wallet State from `wagmi`, the only place it is stored. Call it on every read.
 *
 * `wagmi`'s own `status` can say `connected` for a stored session that no wallet has confirmed.
 * Those stay `loading` until `restoreSession` settles.
 */
export function projectWalletState(config: Pick<Config, "state" | "chains">): WalletState {
  const { status, current, connections } = config.state;
  const connection = current === null ? undefined : connections.get(current);
  if (status === "reconnecting" || (connection && !isLive(connection.connector)))
    return { status: "loading" };

  const address = connection?.accounts[0];
  if (!connection || !address) return { status: "disconnected" };

  const { connector, chainId } = connection;
  const chain = config.chains.find(({ id }) => id === chainId);
  return chain
    ? { status: "connected", address, connector, chain }
    : { status: "unsupported-chain", address, connector, chainId };
}

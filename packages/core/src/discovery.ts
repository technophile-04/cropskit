import type { Config, Connector } from "@wagmi/core";
import { getWalletMeta } from "./wallet-meta.ts";

/**
 * The wallets to show in a picker, in order: installed ones first, and the most recently used one
 * ahead of its peers. Connectors that reach the same wallet collapse into one row, and `injected()`
 * appears only when no wallet has announced itself over EIP-6963.
 *
 * Call it again when `config.connectors` changes, because extensions can announce themselves late.
 */
export function orderWallets(
  config: Config,
  options: {
    /** `wagmi` keeps this in `config.storage` under `recentConnectorId`. */
    recentConnectorId?: string | null | undefined;
  } = {},
): readonly Connector[] {
  // Asked of EIP-6963 directly, because `wagmi` adds no connector for an announced wallet that the
  // app already configured one for.
  const announced = new Set<string>(
    // oxlint-disable-next-line no-underscore-dangle -- `wagmi` has no public way to read announcements.
    config._internal.mipd?.getProviders().map(({ info }) => info.rdns),
  );

  const rdnsOf = ({ id, rdns }: Connector): readonly string[] => {
    if (rdns !== undefined) return typeof rdns === "string" ? [rdns] : rdns;
    // `wagmi` uses the rdns as the id of the connectors it creates for announced wallets.
    return announced.has(id) ? [id] : [];
  };
  const isLegacy = (connector: Connector): boolean =>
    connector.type === "injected" && rdnsOf(connector).length === 0;
  const isInstalled = (connector: Connector): boolean =>
    isLegacy(connector) || rdnsOf(connector).some((rdns) => announced.has(rdns));
  const rank = (connector: Connector): number =>
    (isInstalled(connector) ? 0 : 2) + (connector.id === options.recentConnectorId ? 0 : 1);

  const shown = new Set<string>();
  return config.connectors
    .filter((connector) => getWalletMeta(connector).listed)
    .filter((connector) => announced.size === 0 || !isLegacy(connector))
    .toSorted((a, b) => rank(a) - rank(b))
    .filter((connector) => {
      const names = rdnsOf(connector);
      if (names.some((rdns) => shown.has(rdns))) return false;
      for (const rdns of names) shown.add(rdns);
      return true;
    });
}

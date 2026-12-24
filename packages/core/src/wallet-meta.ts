import type { Connector, CreateConnectorFn } from "@wagmi/core";

/** Wallet Metadata: hints about how to present a wallet. It never changes what the wallet can do. */
export type WalletMeta = {
  /** `"external"` when the wallet opens its own UI, so that ours should step aside. */
  presents?: "inline" | "external";
  /** Section of the picker. The named groups have a default heading; any other string is allowed. */
  group?: "installed" | "mobile" | "social" | "hardware" | "dev" | (string & {});
  /** `false` keeps the wallet out of the picker. It can still reconnect. */
  listed?: boolean;
};

/** `WalletMeta` with defaults applied. Only `group` can be unknown. */
export type ResolvedWalletMeta = WalletMeta & Required<Pick<WalletMeta, "presents" | "listed">>;

// A registered symbol, so that two installed copies of this package still agree on it.
const META: unique symbol = Symbol.for("cropskit.walletMeta");
type WithMeta = { [META]?: WalletMeta };

/** Attaches Wallet Metadata to any `wagmi` connector. Connectors work without it. */
export function wallet<const connectorFn extends CreateConnectorFn>(
  connectorFn: connectorFn,
  meta: WalletMeta,
): connectorFn {
  const withMeta: CreateConnectorFn = (config) => {
    const connector: ReturnType<CreateConnectorFn> & WithMeta = connectorFn(config);
    // Mutated, not copied: `wagmi` connectors use getters that a copy would freeze.
    connector[META] = { ...connector[META], ...meta };
    return connector;
  };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- it returns what `connectorFn` does, plus one symbol.
  return withMeta as connectorFn;
}

/** Reads a connector's Wallet Metadata, with defaults for wallets that carry none. */
export function getWalletMeta(connector: Connector & WithMeta): ResolvedWalletMeta {
  return {
    presents: "inline",
    listed: true,
    // `wagmi` gives this type to every browser-injected wallet, including EIP-6963 ones.
    ...(connector.type === "injected" && { group: "installed" }),
    ...connector[META],
  };
}

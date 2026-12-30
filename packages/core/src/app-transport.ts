import type { Config } from "@wagmi/core";
import type { Transport } from "viem";

/**
 * Where a connector finds the app's `client`: on its emitter, the one object that both hold. `wagmi`
 * gives a connector the app's `transports`, and nothing in their place when the app has a `client`.
 * This can go once it does. A registered symbol, because the connectors are in other packages.
 */
const CLIENT_TRANSPORT: unique symbol = Symbol.for("cropskit.clientTransport");

/** Lets the connectors of an app reach its chains through its `client`, if it has one. */
export function shareClient(config: Config): void {
  // oxlint-disable-next-line no-underscore-dangle, typescript/no-unnecessary-condition -- `wagmi` types it as always there, and tells nowhere else.
  if (config._internal.transports) return;
  const transportOf = (chainId: number): Transport | undefined => {
    if (!config.chains.some(({ id }) => id === chainId)) return undefined;
    return () => {
      const { request, transport } = config.getClient({ chainId });
      return { config: transport, request, value: transport };
    };
  };
  for (const { emitter } of config.connectors)
    Object.assign(emitter, { [CLIENT_TRANSPORT]: transportOf });
}

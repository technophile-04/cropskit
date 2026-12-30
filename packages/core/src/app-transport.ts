import type { Config, CreateConnectorFn } from "@wagmi/core";
import type { Transport } from "viem";

/**
 * On the emitter, the one object that a connector and its app both hold. `wagmi` gives a connector the
 * app's `transports`, and nothing in their place when the app has a `client`. This can go once it does.
 * A registered symbol, so that two installed copies of this package still agree on it.
 */
const APP: unique symbol = Symbol.for("cropskit.app");
type WithApp = { [APP]?: Config };

/** Lets the connectors of an app reach its `client`. */
export function introduceApp(config: Config): void {
  for (const { emitter } of config.connectors) Object.assign(emitter, { [APP]: config });
}

/**
 * How the app reaches a chain, for a connector that reads from it: the app's own `transports`, or its
 * `client`. Pass what `wagmi` gave the connector, and ask on every read, because a `client` is known
 * only once `restoreSession` or `useWallet` has run. Until then it returns `undefined`.
 */
export function getAppTransport(
  config: Parameters<CreateConnectorFn>[0],
  chainId: number,
): Transport | undefined {
  const { [APP]: app }: typeof config.emitter & WithApp = config.emitter;
  const configured = config.transports?.[chainId];
  if (configured || !app) return configured;
  return () => {
    const { request, transport } = app.getClient({ chainId });
    return { config: transport, request, value: transport };
  };
}

import type { CreateConnectorFn } from "@wagmi/core";
import { type EIP1193RequestFn, http, type Transport } from "viem";

export type AppConfig = Parameters<CreateConnectorFn>[0];

/**
 * On the emitter, where `restoreSession` leaves the way to a chain in an app that has a `client` in
 * place of `transports`. A registered symbol, because it is `@cropskit/core` that sets it.
 */
const CLIENT_TRANSPORT: unique symbol = Symbol.for("cropskit.clientTransport");
type WithClient = { [CLIENT_TRANSPORT]?: (chainId: number) => Transport | undefined };

/**
 * The app's own way to a chain, or the chain's default RPC. Looked up on every request, because the
 * session can be restored after the wallet has connected.
 */
export function appTransport({ emitter, transports }: AppConfig, chainId: number): Transport {
  const own: typeof emitter & WithClient = emitter;
  const byDefault = http();
  return (parameters) => {
    let used: Transport | undefined;
    let opened: ReturnType<Transport> | undefined;
    const request: EIP1193RequestFn = (args, options) => {
      const next = transports?.[chainId] ?? own[CLIENT_TRANSPORT]?.(chainId) ?? byDefault;
      if (!opened || next !== used) opened = next(parameters);
      used = next;
      return opened.request(args, options);
    };
    return { config: { key: "app", name: "App", type: "app", request }, request };
  };
}

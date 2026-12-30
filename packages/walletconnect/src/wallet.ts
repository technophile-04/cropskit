import { wallet } from "@cropskit/core/config";
import { pairingConnector } from "@cropskit/core/pairing";
import type { WalletConnectOptions } from "./options.ts";
import { createTransport, type TransportOf } from "./transport.ts";

/**
 * On the emitter, where `restoreSession` leaves the way to a chain in an app that has a `client` in
 * place of `transports`. A registered symbol, because it is `@cropskit/core` that sets it.
 */
const CLIENT_TRANSPORT: unique symbol = Symbol.for("cropskit.clientTransport");
type WithClient = { [CLIENT_TRANSPORT]?: TransportOf };

/** The official mark, from `@web3icons/core`; see `THIRD-PARTY-NOTICES.md`. */
const ICON =
  "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24'><path fill='%233b99fc' d='M24 0H0v24h24z'/><path fill='%23fff' d='M7.3 9a7 7 0 0 1 9.4 0l.3.4v.4l-1 1h-.3l-.4-.4a5 5 0 0 0-6.6 0l-.5.5H8l-1-1a.3.3 0 0 1 0-.5zm11.6 2.2 1 1v.4l-4.3 4.1a.3.3 0 0 1-.5 0l-3-3h-.2l-3 3a.3.3 0 0 1-.5 0l-4.3-4.1a.3.3 0 0 1 0-.5l1-.9h.4l3 3h.2l3-3a.3.3 0 0 1 .5 0l3.1 3h.1l3-3a.3.3 0 0 1 .5 0'/></svg>";

/** Connects mobile wallets over WalletConnect. Put it in the `connectors` of `createConfig`. */
export function walletConnectWallet(
  options: WalletConnectOptions,
): ReturnType<typeof pairingConnector> {
  return wallet(
    (config) => {
      const emitter: typeof config.emitter & WithClient = config.emitter;
      return pairingConnector({
        name: "WalletConnect",
        icon: ICON,
        transport: createTransport({
          ...options,
          chains: config.chains,
          transportOf: (chainId) =>
            config.transports?.[chainId] ?? emitter[CLIENT_TRANSPORT]?.(chainId),
        }),
      })(config);
    },
    { group: "mobile" },
  );
}

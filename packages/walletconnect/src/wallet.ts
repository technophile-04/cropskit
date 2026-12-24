import { wallet } from "@cropskit/core/config";
import { pairingConnector } from "@cropskit/core/pairing";
import type { WalletConnectOptions } from "./options.ts";
import { walletConnectTransport } from "./transport.ts";

/** Connects mobile wallets over WalletConnect. Put it in the `connectors` of `createConfig`. */
export function walletConnectWallet(
  options: WalletConnectOptions,
): ReturnType<typeof pairingConnector> {
  return wallet(
    (config) =>
      pairingConnector({
        name: "WalletConnect",
        transport: walletConnectTransport({
          ...options,
          chains: config.chains,
          transports: config.transports,
        }),
      })(config),
    { group: "mobile" },
  );
}

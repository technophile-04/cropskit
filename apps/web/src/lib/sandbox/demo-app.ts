import { sandboxConfig } from "./config";
import { demoWallets } from "./demo-wallets";

/** An app with one wallet of each kind, where nobody is connected yet. */
export function demoApp() {
  const { connectors, scan } = demoWallets();
  return { config: sandboxConfig({ connectors }), scan };
}

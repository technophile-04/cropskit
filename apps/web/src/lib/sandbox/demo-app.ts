import { mockWallet, type MockWalletOptions } from "@cropskit/testing";
import { sandboxConfig } from "./config";
import { demoWallets, icon } from "./demo-wallets";
import { answerLater } from "./hostile-apps";

/** An app with one wallet of each kind, where nobody is connected yet. */
export function demoApp() {
  const { connectors, scan } = demoWallets();
  return { config: sandboxConfig({ connectors }), scan };
}

const newWallet = (options?: MockWalletOptions) =>
  mockWallet({
    id: "sandbox",
    name: "Sandbox Browser",
    icon: icon("#0f6e6e", "M7 8h18v16H7zm0 5h18M10 10.5h1.5m2 0h1.5"),
    onSwitchChain: answerLater,
    ...options,
  });

/** The smallest one: a single wallet, where nobody is connected yet. */
export function browserApp() {
  const wallet = newWallet({ connectDelayMs: 1_100 });
  return { wallet, config: sandboxConfig({ connectors: [wallet] }) };
}

/** Someone who connected on an earlier visit, on Ethereum unless `options` say otherwise. */
export function returningApp(options?: MockWalletOptions) {
  const wallet = newWallet({ isAuthorized: true, ...options });
  return { wallet, config: sandboxConfig({ connectors: [wallet], recent: "sandbox" }) };
}

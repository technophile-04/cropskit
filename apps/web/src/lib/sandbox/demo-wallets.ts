import { wallet } from "@cropskit/core/config";
import { mockPairingWallet, type MockPairingWallet, mockWallet } from "@cropskit/testing";
import { ATG, LOCAL_ACCOUNT, PHONE_ACCOUNT } from "./demo-chain";

/** A white line on a colored square, on a grid of 32. */
export const icon = (color: string, path: string): string =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="${color}" d="M0 0h32v32H0z"/><path fill="none" stroke="#fff" stroke-width="2" d="${path}"/></svg>`,
  )}`;

/** The Wallet of most previews, whatever it is scripted to do. */
export const SANDBOX_BROWSER = {
  id: "sandbox",
  name: "Sandbox Browser",
  icon: icon("#0f6e6e", "M7 8h18v16H7zm0 5h18M10 10.5h1.5m2 0h1.5"),
};

/** A phone inside this page, as a wallet that pairs. It scans the code that is showing with `approve`. */
export const demoPhone = (): MockPairingWallet =>
  mockPairingWallet({
    id: "demo-phone",
    name: "Phone QR (demo)",
    icon: icon("#15151d", "M11 6h10v20H11zm4 17h2"),
    accounts: [PHONE_ACCOUNT],
    uriDelayMs: 0,
    // A phone that really scans it has no app for this, so it opens nothing.
    scheme: "cropskit-demo",
  });

/** Sandbox wallets that say what they are. None of them borrows the name of a real one. */
export function demoWallets() {
  const phone = demoPhone();
  const dev = mockWallet({
    id: "dev",
    name: "Dev Wallet",
    icon: icon("#3d33b8", "m9 11 5 5-5 5m8 0h7"),
    accounts: [ATG],
    connectDelayMs: 1_100,
  });
  const browser = mockWallet({
    ...SANDBOX_BROWSER,
    accounts: [LOCAL_ACCOUNT],
    connectDelayMs: 1_100,
  });
  return {
    connectors: [dev, browser, wallet(phone, { group: "mobile" })],
    scan: () => phone.approve(),
    /** The user approves this page in the Dev Wallet before it asks. */
    approve: () => dev.emitAccountsChanged([ATG]),
  };
}

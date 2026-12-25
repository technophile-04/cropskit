import { wallet } from "@cropskit/core/config";
import { pairingConnector, type PairingTransport } from "@cropskit/core/pairing";
import { mockWallet } from "@cropskit/testing";
import { type Hex, toHex } from "viem";
import { LOCAL_ACCOUNT, PHONE_ACCOUNT, VITALIK } from "./demo-chain";

const random = (bytes: number): Hex => toHex(crypto.getRandomValues(new Uint8Array(bytes)));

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

/** As long as a code of WalletConnect, and nothing that a real phone would open. */
function pairingCode(): string {
  const expiry = Math.floor(Date.now() / 1_000) + 5 * 60;
  return `cropskit-demo:${random(32).slice(2)}@2?relay=this-page&symKey=${random(32).slice(2)}&expiryTimestamp=${expiry}`;
}

/** A phone inside this page, as a wallet that pairs. */
export function demoPhone() {
  const phone = mockWallet({ accounts: [PHONE_ACCOUNT] });
  let approve: (() => void) | undefined;
  const transport: PairingTransport = {
    id: "demo-phone",
    connect: ({ onUri, signal }) =>
      new Promise((resolve, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        approve = () =>
          void phone.provider
            .request({ method: "eth_requestAccounts" })
            .then(() => resolve(phone.provider), reject);
        onUri(pairingCode());
      }),
    // It has no account to offer until a scan, nor after a disconnect.
    restore: async () => phone.provider,
    disconnect: async () => phone.emitAccountsChanged([]),
  };
  const connector = pairingConnector({
    transport,
    name: "Phone QR (demo)",
    icon: icon("#15151d", "M11 6h10v20H11zm4 17h2"),
  });
  return {
    connector,
    /** Points the camera of the phone at the code that is showing. */
    scan: () => approve?.(),
  };
}

/** Sandbox wallets that say what they are. None of them borrows the name of a real one. */
export function demoWallets() {
  const phone = demoPhone();
  const dev = mockWallet({
    id: "dev",
    name: "Dev Wallet",
    icon: icon("#3d33b8", "m9 11 5 5-5 5m8 0h7"),
    accounts: [VITALIK],
    connectDelayMs: 1_100,
  });
  const browser = mockWallet({
    ...SANDBOX_BROWSER,
    accounts: [LOCAL_ACCOUNT],
    connectDelayMs: 1_100,
  });
  return {
    connectors: [dev, browser, wallet(phone.connector, { group: "mobile" })],
    scan: phone.scan,
    /** The user approves this page in the Dev Wallet before it asks. */
    approve: () => dev.emitAccountsChanged([VITALIK]),
  };
}

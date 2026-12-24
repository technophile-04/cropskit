import { wallet } from "@cropskit/core/config";
import { pairingConnector, type PairingTransport } from "@cropskit/core/pairing";
import { mockWallet, type MockWalletOptions } from "@cropskit/testing";
import { formatEther, type Hex, hexToString, isHex, toHex } from "viem";
import type { CreateConnectorFn } from "wagmi";
import { askUser } from "./approvals";
import { LOCAL_ACCOUNT, PHONE_ACCOUNT, VITALIK } from "./demo-chain";

const random = (bytes: number): Hex => toHex(crypto.getRandomValues(new Uint8Array(bytes)));

/** How a sandbox wallet answers what a form can ask. It signs nothing: the results are random. */
const answersOf = (name: string): NonNullable<MockWalletOptions["answers"]> => ({
  eth_sendTransaction: async ([{ to, value = "0x0" }]) => {
    await askUser(
      name,
      `Send ${formatEther(BigInt(value))} ETH to ${to.slice(0, 6)}…${to.slice(-4)}`,
    );
    return random(32);
  },
  personal_sign: async ([message]) => {
    await askUser(name, `Sign “${isHex(message) ? hexToString(message) : String(message)}”`);
    return random(65);
  },
});

/** A white line on a colored square, on a grid of 32. */
export const icon = (color: string, path: string): string =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="${color}" d="M0 0h32v32H0z"/><path fill="none" stroke="#fff" stroke-width="2" d="${path}"/></svg>`,
  )}`;

const PHONE = "Phone QR (demo)";

const wallets: readonly MockWalletOptions[] = [
  {
    id: "dev",
    name: "Dev Wallet",
    icon: icon("#3d33b8", "m9 11 5 5-5 5m8 0h7"),
    accounts: [VITALIK],
  },
  {
    id: "sandbox",
    name: "Sandbox Browser",
    icon: icon("#0f6e6e", "M7 8h18v16H7zm0 5h18M10 10.5h1.5m2 0h1.5"),
    accounts: [LOCAL_ACCOUNT],
  },
];

/** As long as a code of WalletConnect, and nothing that a real phone would open. */
function pairingCode(): string {
  const expiry = Math.floor(Date.now() / 1_000) + 5 * 60;
  return `cropskit-demo:${random(32).slice(2)}@2?relay=this-page&symKey=${random(32).slice(2)}&expiryTimestamp=${expiry}`;
}

/** A phone inside this page. `scan` points its camera at the code that is showing. */
function demoPhone() {
  const phone = mockWallet({ accounts: [PHONE_ACCOUNT], answers: answersOf(PHONE) });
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
    disconnect: async () => phone.emitAccountsChanged([]),
  };
  return { transport, scan: () => approve?.() };
}

export type DemoWallets = { connectors: CreateConnectorFn[]; scan: () => void };

/** Sandbox wallets that say what they are. None of them borrows the name of a real one. */
export function demoWallets(): DemoWallets {
  const { transport, scan } = demoPhone();
  return {
    connectors: [
      ...wallets.map((options) =>
        mockWallet({
          ...options,
          connectDelayMs: 1_100,
          answers: answersOf(options.name ?? ""),
        }),
      ),
      wallet(
        pairingConnector({
          transport,
          name: PHONE,
          icon: icon("#15151d", "M11 6h10v20H11zm4 17h2"),
        }),
        { group: "mobile" },
      ),
    ],
    scan,
  };
}

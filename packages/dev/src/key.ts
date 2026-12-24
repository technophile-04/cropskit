import { CropsKitError } from "@cropskit/core/config";
import type { Hex } from "viem";
import { generatePrivateKey, privateKeyToAddress } from "viem/accounts";

export type DevKeyOptions = {
  /**
   * How long the key lasts: `"session"`, the default, until the tab closes, or `"local"` until it is
   * cleared, shared by all tabs. Use the same value here as in `devWallet()`.
   */
  storage?: "session" | "local";
};

const KEY = "cropskit.devWallet.privateKey";
/** Tells the wallets in this tab that the key changed. Other tabs get a `storage` event. */
const CHANGED = "cropskit:dev-wallet";

/** Browsers can refuse even to hand the storage over, for example in a sandboxed iframe. */
function withStorage<T>({ storage = "session" }: DevKeyOptions, use: (area: Storage) => T): T {
  try {
    return use(storage === "local" ? window.localStorage : window.sessionStorage);
  } catch (cause) {
    throw new CropsKitError("E_STORAGE_UNAVAILABLE", { cause });
  }
}

function change(options: DevKeyOptions, use: (area: Storage) => void): void {
  withStorage(options, use);
  window.dispatchEvent(new Event(CHANGED));
}

/** The Dev Wallet's private key, or `undefined` if this browser has none yet. Never makes one. */
export function getDevPrivateKey(options: DevKeyOptions = {}): Hex | undefined {
  if (typeof window === "undefined") return undefined;
  const key = withStorage(options, (area) => area.getItem(KEY));
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the pattern has just checked it.
  return key !== null && /^0x[0-9a-f]{64}$/i.test(key) ? (key as Hex) : undefined;
}

/** The Dev Wallet's private key, for a "Copy private key" button. Throws if there is none yet. */
export function exportDevPrivateKey(options: DevKeyOptions = {}): Hex {
  const key = getDevPrivateKey(options);
  if (!key) throw new Error("There is no key to export. Connect the Dev Wallet once to make one.");
  return key;
}

/** Makes this the Dev Wallet's private key. A connected wallet switches to its account at once. */
export function setDevPrivateKey(privateKey: Hex, options: DevKeyOptions = {}): void {
  privateKeyToAddress(privateKey); // Throws if it is not one, before anything is lost.
  change(options, (area) => area.setItem(KEY, privateKey));
}

/** Forgets the Dev Wallet's private key, and with it the account. A connected wallet disconnects. */
export function clearDevWallet(options: DevKeyOptions = {}): void {
  change(options, (area) => area.removeItem(KEY));
}

/** Makes and stores a new key. Only for a user who asked to connect and has none. */
export function createDevPrivateKey(options: DevKeyOptions): void {
  withStorage(options, (area) => area.setItem(KEY, generatePrivateKey()));
}

/** Calls back when the stored key may have changed, in this tab or another one. */
export function watchDevPrivateKey(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const events = [CHANGED, "storage"];
  for (const event of events) window.addEventListener(event, onChange);
  return () => {
    for (const event of events) window.removeEventListener(event, onChange);
  };
}

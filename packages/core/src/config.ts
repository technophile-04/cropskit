/** Node-safe entry: import this from server code and `wagmi` config files. */
export { getAppTransport } from "./app-transport.ts";
export { orderWallets } from "./discovery.ts";
export {
  CropsKitError,
  type CropsKitErrorCode,
  type CropsKitErrorJson,
  ERROR_CODES,
  normalizeError,
} from "./errors.ts";
export { getWalletMeta, type ResolvedWalletMeta, wallet, type WalletMeta } from "./wallet-meta.ts";
export { VERSION } from "./version.ts";

export type CropsKitErrorCode =
  | "E_USER_REJECTED"
  | "E_WALLET_LOCKED"
  | "E_CONNECT_TIMEOUT"
  | "E_RECONNECT_TIMEOUT"
  | "E_UNSUPPORTED_CHAIN"
  | "E_CONNECTOR_NOT_FOUND"
  | "E_PROVIDER_UNAVAILABLE"
  | "E_PAIRING_EXPIRED"
  | "E_PAIRING_CANCELLED"
  | "E_PAIRING_DOMAIN_NOT_ALLOWED"
  | "E_PAIRING_PROJECT_INVALID"
  | "E_PAIRING_RELAY_UNREACHABLE"
  | "E_SESSION_EXPIRED"
  | "E_STORAGE_UNAVAILABLE"
  | "E_SESSION_RESTORE_FAILED"
  | "E_DISCONNECT_FAILED"
  | "E_METHOD_UNSUPPORTED"
  | "E_ATOMIC_UNSUPPORTED"
  | "E_UPGRADE_REJECTED"
  | "E_SIGN_IN_FAILED"
  | "E_INTERNAL";

type CatalogEntry = { message: string; remediation: string };

/**
 * The one place error text lives. `docs/errors.md` is generated from it.
 * `message` says what happened; `remediation` says what to do next.
 */
const CATALOG: Record<CropsKitErrorCode, CatalogEntry> = {
  E_USER_REJECTED: {
    message: "The request was declined or cancelled.",
    remediation: "Nothing is broken. Let the user try again when they are ready.",
  },
  E_WALLET_LOCKED: {
    message: "The wallet is locked or already has a request open.",
    remediation:
      "Ask the user to open their wallet, unlock it, and finish or dismiss the open request.",
  },
  E_CONNECT_TIMEOUT: {
    message: "The wallet did not answer in time.",
    remediation: "Ask the user to check their wallet for a prompt, then try again.",
  },
  E_RECONNECT_TIMEOUT: {
    message: "The last-used wallet did not respond while its session was being restored.",
    remediation:
      "Offer a normal connect. If it keeps happening, ask the user to restart the wallet extension, or raise `deadlineMs`.",
  },
  E_UNSUPPORTED_CHAIN: {
    message: "The wallet or the app does not support the requested chain.",
    remediation:
      "Switch to a chain in your `wagmi` config, or add this one to `chains` and `transports`.",
  },
  E_CONNECTOR_NOT_FOUND: {
    message: "That wallet is not in this app's `wagmi` config.",
    remediation:
      "Add its connector to `connectors` in `createConfig`, or check that the extension is installed and enabled.",
  },
  E_PROVIDER_UNAVAILABLE: {
    message: "The wallet is not installed, or has lost its connection.",
    remediation: "Ask the user to install, enable or restart the wallet, then reload the page.",
  },
  E_PAIRING_EXPIRED: {
    message: "The pairing code expired before a wallet used it.",
    remediation: "Start a new connection attempt to get a fresh code.",
  },
  E_PAIRING_CANCELLED: {
    message: "Pairing was called off before a wallet connected.",
    remediation: "Start a new connection attempt and approve it in the mobile wallet.",
  },
  E_PAIRING_DOMAIN_NOT_ALLOWED: {
    message: "The pairing relay refused this website's address.",
    remediation:
      "Add this page's exact origin, such as `https://app.example.com` or `http://localhost:3000`, to the allowed domains of your WalletConnect project at https://dashboard.reown.com, then reload.",
  },
  E_PAIRING_PROJECT_INVALID: {
    message: "The pairing relay does not know this app's project id.",
    remediation:
      "Copy the `projectId` again from https://dashboard.reown.com, and check that the environment variable holding it is set in this build.",
  },
  E_PAIRING_RELAY_UNREACHABLE: {
    message: "The pairing relay could not be reached.",
    remediation:
      "Check the internet connection, VPN, firewall and ad blocker. If the app sets a Content Security Policy, allow `wss://relay.walletconnect.org` in `connect-src`. If only this website fails, check the project's allowed domains.",
  },
  E_SESSION_EXPIRED: {
    message: "The session with the wallet has ended.",
    remediation: "Disconnect, then connect again to start a new session.",
  },
  E_STORAGE_UNAVAILABLE: {
    message: "The browser could not save or read the wallet session.",
    remediation:
      "Ask the user to free up storage or clear this website's data, close its other tabs, leave private browsing, then reload.",
  },
  E_SESSION_RESTORE_FAILED: {
    message: "The previous wallet session could not be restored.",
    remediation: "Ask the user to connect again. The `cause` holds the wallet's own error.",
  },
  E_DISCONNECT_FAILED: {
    message: "The wallet did not confirm that it disconnected.",
    remediation:
      "The app is disconnected and will not restore this session. To revoke access too, remove the site inside the wallet.",
  },
  E_METHOD_UNSUPPORTED: {
    message: "The wallet does not support this request.",
    remediation: "Hide the feature for this wallet, or do it in a way that every wallet supports.",
  },
  E_ATOMIC_UNSUPPORTED: {
    message: "The wallet cannot run these calls as one all-or-nothing batch on this chain.",
    remediation:
      "Ask the user for another wallet. Send the calls one by one only if it is safe for the later ones to fail.",
  },
  E_UPGRADE_REJECTED: {
    message: "The user declined the account upgrade that batching needs.",
    remediation: "Explain what the upgrade is for, then let the user try again.",
  },
  E_SIGN_IN_FAILED: {
    message: "The app's server did not complete the sign-in or sign-out.",
    remediation:
      "Let the user try again. If it keeps failing, check that the server expects this page's host and a nonce it issued itself. The `cause` holds its answer.",
  },
  E_INTERNAL: {
    message: "Something unexpected went wrong.",
    remediation: "Inspect `cause` for the original error. If cropskit caused it, open an issue.",
  },
};

/** Every code a `CropsKitError` can carry. */
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `Object.keys` forgets the literal keys.
export const ERROR_CODES: readonly CropsKitErrorCode[] = Object.keys(
  CATALOG,
) as CropsKitErrorCode[];

const DOCS = "https://github.com/technophile-04/cropskit/blob/main/packages/core/docs/errors.md";

export type CropsKitErrorJson = {
  name: "CropsKitError";
  code: CropsKitErrorCode;
  message: string;
  remediation: string;
  docsUrl: string;
  cause?: string;
};

/** The only error type cropskit hands to an app. Branch on `code`; show `message`. */
export class CropsKitError extends Error {
  override readonly name = "CropsKitError" as const;
  readonly code: CropsKitErrorCode;
  readonly remediation: string;
  readonly docsUrl: string;

  constructor(code: CropsKitErrorCode, options?: { cause?: unknown }) {
    super(CATALOG[code].message, options);
    this.code = code;
    this.remediation = CATALOG[code].remediation;
    this.docsUrl = `${DOCS}#${code.toLowerCase()}`;
  }

  /** Flattens `cause` to text, because wallet errors are often circular. */
  toJSON(): CropsKitErrorJson {
    const { name, code, message, remediation, docsUrl, cause } = this;
    const json = { name, code, message, remediation, docsUrl };
    return cause === undefined ? json : { ...json, cause: describe(cause) };
  }
}

function describe(cause: unknown): string {
  if (cause instanceof Error || typeof cause === "string") return String(cause);
  // Wallets also throw bare `{ code, message }` objects.
  const message = property(cause, "message");
  return typeof message === "string" ? message : "Unknown cause";
}

/** EIP-1193, EIP-1474, EIP-3085 and EIP-5792 codes, which every wallet and library agrees on. */
const BY_RPC_CODE: Partial<Record<string, CropsKitErrorCode>> = {
  4001: "E_USER_REJECTED",
  4200: "E_METHOD_UNSUPPORTED",
  4900: "E_PROVIDER_UNAVAILABLE",
  4901: "E_UNSUPPORTED_CHAIN",
  4902: "E_UNSUPPORTED_CHAIN",
  5710: "E_UNSUPPORTED_CHAIN",
  5750: "E_UPGRADE_REJECTED",
  5760: "E_ATOMIC_UNSUPPORTED",
  "-32002": "E_WALLET_LOCKED",
  "-32004": "E_METHOD_UNSUPPORTED",
  "-32601": "E_METHOD_UNSUPPORTED",
};

/** Errors that carry no code, by the `name` that DOM, viem, wagmi and `pairingConnector` give them. */
const BY_NAME: Partial<Record<string, CropsKitErrorCode>> = {
  AbortError: "E_USER_REJECTED",
  TimeoutError: "E_CONNECT_TIMEOUT",
  PairingCancelledError: "E_PAIRING_CANCELLED",
  PairingExpiredError: "E_PAIRING_EXPIRED",
  ProviderNotFoundError: "E_PROVIDER_UNAVAILABLE",
  ConnectorNotFoundError: "E_CONNECTOR_NOT_FOUND",
  ConnectorNotConnectedError: "E_SESSION_EXPIRED",
  ConnectorUnavailableReconnectingError: "E_SESSION_RESTORE_FAILED",
  ChainNotConfiguredError: "E_UNSUPPORTED_CHAIN",
  ConnectorChainMismatchError: "E_UNSUPPORTED_CHAIN",
  SwitchChainNotSupportedError: "E_UNSUPPORTED_CHAIN",
};

function property(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;
}

/** Goes by name, because an app can end up with two installed copies of this package. */
function isCropsKitError(value: unknown): value is CropsKitError {
  return property(value, "name") === "CropsKitError";
}

/**
 * Turns anything thrown by a wallet, viem or wagmi into a `CropsKitError`, with the original as
 * `cause`. Libraries wrap wallet errors, so the innermost error that we recognise decides the code.
 */
export function normalizeError(error: unknown): CropsKitError {
  let code: CropsKitErrorCode = "E_INTERNAL";
  const seen = new Set<unknown>();
  for (let link = error; link !== undefined && !seen.has(link);) {
    if (isCropsKitError(link)) return link;
    seen.add(link);
    const found =
      BY_RPC_CODE[String(property(link, "code"))] ?? BY_NAME[String(property(link, "name"))];
    // That a method is missing says less than what the library around it was trying to do.
    if (found && (found !== "E_METHOD_UNSUPPORTED" || code === "E_INTERNAL")) code = found;
    // `pairingConnector` has looked at the cause already, and says more than it.
    if (code.startsWith("E_PAIRING")) break;
    // MetaMask Mobile puts the wallet's error in `data.originalError` instead of `cause`.
    link = property(link, "cause") ?? property(property(link, "data"), "originalError");
  }
  return new CropsKitError(code, { cause: error });
}

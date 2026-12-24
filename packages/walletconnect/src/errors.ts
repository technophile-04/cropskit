import { CropsKitError, type CropsKitErrorCode } from "@cropskit/core";

/** The SDK reports most failures only as text. The first match wins. */
const BY_MESSAGE: [RegExp, CropsKitErrorCode][] = [
  [/origin|forbidden|\b403\b/i, "E_PAIRING_DOMAIN_NOT_ALLOWED"],
  [/project not found|project ?id|invalid key/i, "E_PAIRING_PROJECT_INVALID"],
  [/quota|storage|indexeddb|idbdatabase/i, "E_STORAGE_UNAVAILABLE"],
  [/proposal expired/i, "E_PAIRING_EXPIRED"],
  [/session topic|recently deleted|no matching key/i, "E_SESSION_EXPIRED"],
  [/no internet|socket|relay|failed to publish/i, "E_PAIRING_RELAY_UNREACHABLE"],
];

const read = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;

/** Turns what the SDK or the wallet throws into an error that says how to fix it. */
export function explain(error: unknown): unknown {
  if (read(error, "name") === "CropsKitError") return error;
  const code = Number(read(error, "code"));
  // CAIP-25 has its own codes for a user who declines, and for chains that the wallet lacks.
  if (code >= 5000 && code <= 5002) return new CropsKitError("E_USER_REJECTED", { cause: error });
  if (code >= 5100 && code <= 5104)
    return new CropsKitError("E_UNSUPPORTED_CHAIN", { cause: error });
  // Any other code is the wallet's own, and `normalizeError` knows the standard ones. Smaller
  // numbers are the legacy codes of DOM errors.
  if (Math.abs(code) >= 1000) return error;
  const text = `${String(read(error, "name"))} ${String(read(error, "message"))}`;
  const known = BY_MESSAGE.find(([pattern]) => pattern.test(text));
  return known ? new CropsKitError(known[1], { cause: error }) : error;
}

/** Waits for `work`, but fails with `code` if it takes longer than `ms`. */
export async function within<T>(work: Promise<T>, ms: number, code: CropsKitErrorCode): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expiry = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new CropsKitError(code)), ms);
  });
  try {
    return await Promise.race([work, expiry]);
  } finally {
    clearTimeout(timer);
  }
}

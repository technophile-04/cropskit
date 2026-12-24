/**
 * Addresses that name their chain: ERC-7828 as text, and ERC-7930 as bytes. Neither is final: this
 * entry point can change or go away in any release.
 */
import {
  type Address,
  getAddress,
  type Hex,
  hexToNumber,
  isAddress,
  isHex,
  keccak256,
  numberToHex,
  size,
  slice,
} from "viem";

export type ParsedInteropAddress =
  | {
      status: "valid";
      /** An address, or an ENS name such as `alice.eth`, which has to be resolved for this chain. */
      address: string;
      /** As written: `eip155:8453`, or a label such as `base`, which stands for `base.on.eth`. */
      chain: string;
      /** Only if `chain` says so by itself. Resolve a label to get it. */
      chainId?: number;
      /**
       * The checksum, if it could not be checked because a name or a label comes first. Once both are
       * resolved, compare it with `getInteropChecksum`.
       */
      uncheckedChecksum?: string;
    }
  /** It was mistyped or tampered with. Do not send anything there. */
  | { status: "wrong-checksum" }
  | { status: "malformed" };

export type DecodedInteropAddress =
  /** Has an address, a chain, or both. */
  | { status: "valid"; address?: Address; chainId?: number }
  /** Another version, or a chain that is not an EVM one. */
  | { status: "unsupported" }
  | { status: "malformed" };

const NAME = /^([\w.\-:%]+)@([\w.\-:]+)(?:#([\dA-F]{8}))?$/;
const ANY_CASE_ADDRESS = /^0x[\da-f]{40}$/i;
/** A chain id as EIP-155 chains write theirs, without leading zeros. */
const EVM_CHAIN = /^eip155:([1-9]\d*)$/;

const VERSION = "0x0001";
const EVM = "0x0000";

/** Without the `0x`, and with whole bytes. */
const bytesOf = (value: Hex): string => (value.length % 2 === 0 ? "" : "0") + value.slice(2);
const field = (bytes: string): string => bytesOf(numberToHex(bytes.length / 2)) + bytes;

/** Encodes an EVM address, a chain, or both as an ERC-7930 Interoperable Address. */
export function encodeInteropAddress({
  address,
  chainId,
}: { address: Address; chainId?: number } | { address?: never; chainId: number }): Hex {
  const chain = chainId === undefined ? "" : bytesOf(numberToHex(chainId));
  const account = address === undefined ? "" : getAddress(address).slice(2).toLowerCase();
  return `${VERSION}${EVM.slice(2)}${field(chain)}${field(account)}`;
}

/** Decodes an ERC-7930 Interoperable Address of an EVM chain. */
export function decodeInteropAddress(data: Hex): DecodedInteropAddress {
  if (!isHex(data) || data.length % 2 !== 0 || size(data) < 6) return { status: "malformed" };
  if (slice(data, 0, 2) !== VERSION || slice(data, 2, 4) !== EVM) return { status: "unsupported" };
  const chainEnd = 5 + hexToNumber(slice(data, 4, 5));
  if (size(data) <= chainEnd) return { status: "malformed" };
  const chain = data.slice(2 + 5 * 2, 2 + chainEnd * 2);
  const account = data.slice(2 + (chainEnd + 1) * 2);
  const accountSize = hexToNumber(slice(data, chainEnd, chainEnd + 1));
  if (
    account.length !== accountSize * 2 ||
    (accountSize !== 0 && accountSize !== 20) ||
    (chain === "" && account === "") ||
    // There is one way to write each chain, or the same address would have several checksums.
    chain.startsWith("00")
  )
    return { status: "malformed" };
  const chainId = Number(`0x${chain || "0"}`);
  if (!Number.isSafeInteger(chainId)) return { status: "unsupported" };
  return {
    status: "valid",
    ...(account && { address: getAddress(`0x${account}`) }),
    ...(chain && { chainId }),
  };
}

/** The 8 characters after the `#` in an ERC-7828 name. */
export function getInteropChecksum(target: { address: Address; chainId: number }): string {
  // Everything but the version.
  return keccak256(slice(encodeInteropAddress(target), 2))
    .slice(2, 10)
    .toUpperCase();
}

/**
 * Writes an address together with its chain, for people to read and copy (ERC-7828):
 * `0x…@eip155:1#80B12379` or `alice.eth@base`. The checksum is there if both the address and the
 * chain are given as such, not as an ENS name or a label.
 */
export function formatInteropAddress({
  address,
  chain,
}: {
  /** An address, or an ENS name. */
  address: string;
  /** A chain id, or a label that is registered under `on.eth`, such as `base`. */
  chain: number | string;
}): string {
  const isRaw = ANY_CASE_ADDRESS.test(address);
  // Names can have characters, such as emoji, that the format has no room for.
  const target = isRaw ? getAddress(address) : encodeURIComponent(address);
  if (typeof chain === "string") return `${target}@${chain}`;
  const name = `${target}@eip155:${chain}`;
  return isRaw
    ? `${name}#${getInteropChecksum({ address: getAddress(address), chainId: chain })}`
    : name;
}

function decodeName(text: string): string | undefined {
  try {
    return decodeURIComponent(text);
  } catch {
    return undefined;
  }
}

/** Reads what `formatInteropAddress` writes. It resolves nothing and never throws. */
export function parseInteropAddress(text: string): ParsedInteropAddress {
  const [, encoded = "", chain = "", checksum] = NAME.exec(text) ?? [];
  const address = decodeName(encoded);
  if (!address || !chain) return { status: "malformed" };

  const [, reference] = EVM_CHAIN.exec(chain) ?? [];
  const chainId = reference === undefined ? undefined : Number(reference);
  const isRaw = ANY_CASE_ADDRESS.test(address);
  if (chain.startsWith("eip155:")) {
    if (chainId === undefined || !Number.isSafeInteger(chainId)) return { status: "malformed" };
    if (!isRaw && !address.includes(".")) return { status: "malformed" };
  }
  // Its own mix of upper and lower case is a checksum too (EIP-55).
  if (isRaw && !isAddress(address)) return { status: "wrong-checksum" };

  const parsed = { status: "valid", address, chain, ...(chainId && { chainId }) } as const;
  if (checksum === undefined) return parsed;
  if (!isAddress(address) || !chainId) return { ...parsed, uncheckedChecksum: checksum };
  return checksum === getInteropChecksum({ address, chainId })
    ? parsed
    : { status: "wrong-checksum" };
}

import { encodeAbiParameters, type Hex, parseAbiParameters, toFunctionSelector, toHex } from "viem";
import { packetToBytes } from "viem/ens";

/** Someone whose names this page knows by heart. The first one is what their address calls itself. */
export type Named = { address: Hex; names: readonly string[]; avatar?: string };

const NOBODY = "0x0000000000000000000000000000000000000000";
const REVERSE = toFunctionSelector("reverseWithGateways(bytes,uint256,string[])");
const ADDRESS_RECORD = toFunctionSelector("addr(bytes32)").slice(2);

/** Addresses arrive in the mixed case of their checksum. */
const mentions = (data: Hex, part: Hex): boolean =>
  data.toLowerCase().includes(part.slice(2).toLowerCase());

/**
 * What ENS's Universal Resolver answers to `data` about `people`, or `undefined` if it is about
 * someone else.
 */
export function resolveEns(data: Hex, people: readonly Named[]): Hex | undefined {
  if (data.startsWith(REVERSE)) {
    const owner = people.find(({ address }) => mentions(data, address));
    if (!owner) return undefined;
    return encodeAbiParameters(parseAbiParameters("string, address, address"), [
      owner.names[0] ?? "",
      NOBODY,
      NOBODY,
    ]);
  }
  const owner = people.find(({ names }) =>
    names.some((name) => mentions(data, toHex(packetToBytes(name)))),
  );
  if (!owner) return undefined;
  const isAddressLookup = data.includes(ADDRESS_RECORD);
  if (!isAddressLookup && owner.avatar === undefined) return undefined;
  const record = isAddressLookup
    ? encodeAbiParameters(parseAbiParameters("address"), [owner.address])
    : encodeAbiParameters(parseAbiParameters("string"), [owner.avatar ?? ""]);
  return encodeAbiParameters(parseAbiParameters("bytes, address"), [record, NOBODY]);
}

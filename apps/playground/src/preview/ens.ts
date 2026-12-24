import { encodeAbiParameters, type Hex, parseAbiParameters, toFunctionSelector, toHex } from "viem";
import { packetToBytes } from "viem/ens";

/** Someone with names. The first one is what their address calls itself. */
export type Named = { address: Hex; names: readonly string[]; avatar: string };

const NOBODY = "0x0000000000000000000000000000000000000000";
const REVERSE = toFunctionSelector("reverseWithGateways(bytes,uint256,string[])");
const ADDRESS_RECORD = toFunctionSelector("addr(bytes32)").slice(2);
const TEXT_RECORD = toFunctionSelector("text(bytes32,string)").slice(2);

/** Addresses arrive in the mixed case of their checksum. */
const mentions = (data: Hex, part: Hex): boolean =>
  data.toLowerCase().includes(part.slice(2).toLowerCase());

/** What ENS's Universal Resolver answers to `data` on a chain where only `named` has a name. */
export function resolveEns(data: Hex, { address, names, avatar }: Named): Hex {
  if (data.startsWith(REVERSE))
    return encodeAbiParameters(parseAbiParameters("string, address, address"), [
      mentions(data, address) ? (names[0] ?? "") : "",
      NOBODY,
      NOBODY,
    ]);
  const isKnown = names.some((name) => mentions(data, toHex(packetToBytes(name))));
  let record: Hex = "0x";
  if (data.includes(ADDRESS_RECORD))
    record = encodeAbiParameters(parseAbiParameters("address"), [isKnown ? address : NOBODY]);
  else if (data.includes(TEXT_RECORD))
    record = encodeAbiParameters(parseAbiParameters("string"), [isKnown ? avatar : ""]);
  return encodeAbiParameters(parseAbiParameters("bytes, address"), [record, NOBODY]);
}

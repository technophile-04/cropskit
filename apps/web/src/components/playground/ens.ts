import { encodeAbiParameters, type Hex, parseAbiParameters, toFunctionSelector } from "viem";

/** Someone whose name this page knows by heart. */
export type Named = { address: Hex; name: string; avatar: string };

const NOBODY = "0x0000000000000000000000000000000000000000";
const REVERSE = toFunctionSelector("reverseWithGateways(bytes,uint256,string[])");
const ADDRESS_RECORD = toFunctionSelector("addr(bytes32)").slice(2);

/**
 * What ENS's Universal Resolver answers to `data` if there is one name in the world. The kit asks for
 * the name of an address, whether that name points back at it, and for the avatar.
 */
export function resolveEns(data: Hex, { address, name, avatar }: Named): Hex {
  if (!data.startsWith(REVERSE)) {
    const record = data.includes(ADDRESS_RECORD)
      ? encodeAbiParameters(parseAbiParameters("address"), [address])
      : encodeAbiParameters(parseAbiParameters("string"), [avatar]);
    return encodeAbiParameters(parseAbiParameters("bytes, address"), [record, NOBODY]);
  }
  // Addresses arrive in the mixed case of their checksum.
  const isTheirs = data.toLowerCase().includes(address.slice(2).toLowerCase());
  return encodeAbiParameters(parseAbiParameters("string, address, address"), [
    isTheirs ? name : "",
    NOBODY,
    NOBODY,
  ]);
}

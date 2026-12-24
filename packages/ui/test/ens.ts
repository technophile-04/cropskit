import {
  type Address,
  encodeAbiParameters,
  type Hex,
  parseAbiParameters,
  toFunctionSelector,
} from "viem";

const NOBODY = "0x0000000000000000000000000000000000000000";
const REVERSE = toFunctionSelector("reverseWithGateways(bytes,uint256,string[])");

/**
 * Answers for ENS's Universal Resolver, encoded as that contract does. `claims` is the name an
 * address says it has, and `owner` who the name says it belongs to.
 */
export function ens({ claims, owner }: { claims: string; owner: Address }) {
  return async ({ method, params }: { method: string; params?: unknown }): Promise<unknown> => {
    if (method === "eth_chainId") return "0x1";
    const [call]: [{ data: Hex }?] =
      method === "eth_call" && Array.isArray(params) ? [params[0]] : [];
    if (!call) throw new Error(`The test RPC does not know ${method}`);
    if (call.data.startsWith(REVERSE))
      return encodeAbiParameters(parseAbiParameters("string, address, address"), [
        claims,
        NOBODY,
        NOBODY,
      ]);
    // The only record the app may ask for besides the address is the avatar, and there is none.
    const wantsAddress = call.data.includes("3b3b57de");
    const record = wantsAddress
      ? encodeAbiParameters(parseAbiParameters("address"), [owner])
      : encodeAbiParameters(parseAbiParameters("string"), [""]);
    return encodeAbiParameters(parseAbiParameters("bytes, address"), [record, NOBODY]);
  };
}

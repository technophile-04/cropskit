import {
  type CustomTransport,
  custom,
  encodeAbiParameters,
  type Hex,
  parseAbiParameters,
  toFunctionSelector,
  toHex,
} from "viem";
import { packetToBytes } from "viem/ens";
import portrait from "./atg.webp?inline";

/** Austin Griffith's, on mainnet too: `atg.eth` belongs to it, and it calls itself the other name. */
export const ATG = "0x34aA3F359A9D614239015126635CE7732c18fDF3";
const PRIMARY_NAME = "austingriffith.eth";
const NAMES = ["atg.eth", PRIMARY_NAME];

const NOBODY = "0x0000000000000000000000000000000000000000";
const REVERSE = toFunctionSelector("reverseWithGateways(bytes,uint256,string[])");
const ADDRESS_RECORD = toFunctionSelector("addr(bytes32)").slice(2);
const TEXT_RECORD = toFunctionSelector("text(bytes32,string)").slice(2);
const text = parseAbiParameters("string");

/** Addresses arrive in the mixed case of their checksum. */
const mentions = (data: Hex, part: Hex): boolean =>
  data.toLowerCase().includes(part.slice(2).toLowerCase());

/** Answers for ENS's Universal Resolver, with the records that these names have on mainnet. */
function resolveEns(data: Hex): Hex {
  if (data.startsWith(REVERSE))
    return encodeAbiParameters(parseAbiParameters("string, address, address"), [
      mentions(data, ATG) ? PRIMARY_NAME : "",
      NOBODY,
      NOBODY,
    ]);
  const isKnown = NAMES.some((name) => mentions(data, toHex(packetToBytes(name))));
  let record: Hex = "0x";
  if (data.includes(ADDRESS_RECORD))
    record = encodeAbiParameters(parseAbiParameters("address"), [isKnown ? ATG : NOBODY]);
  // On mainnet only the primary name has an avatar. Here both do, so that the account shows one.
  else if (data.includes(TEXT_RECORD))
    record = encodeAbiParameters(text, [isKnown ? portrait : ""]);
  return encodeAbiParameters(parseAbiParameters("bytes, address"), [record, NOBODY]);
}

/** Every transfer makes it into a block, after long enough to see that it had to. */
async function minedReceipt(params: unknown): Promise<unknown> {
  await new Promise((resolve) => setTimeout(resolve, 900));
  const [transactionHash]: unknown[] = Array.isArray(params) ? params : [];
  return { transactionHash, blockNumber: "0x1", status: "0x1", logs: [] };
}

/** A chain inside this page, where every account has 1.5 ETH. */
export function simulatedChain(): CustomTransport {
  return custom({
    request: async ({ method, params }: { method: string; params?: unknown }) => {
      if (method === "eth_getBalance") return "0x14d1120d7b160000";
      if (method === "eth_getTransactionReceipt") return minedReceipt(params);
      const [call]: [{ data?: Hex }?] = Array.isArray(params) ? [params[0]] : [];
      return method === "eth_call" && call?.data ? resolveEns(call.data) : "0x1";
    },
  });
}

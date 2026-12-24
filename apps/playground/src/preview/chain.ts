import { type CustomTransport, custom, type Hex } from "viem";
import portrait from "./atg.webp?inline";
import { type Named, resolveEns } from "./ens.ts";

/** Austin Griffith's, on mainnet too: `atg.eth` belongs to it, and it calls itself the other name. */
export const ATG = "0x34aA3F359A9D614239015126635CE7732c18fDF3";
/** On mainnet only the first name has an avatar. Here both do, so that the account shows one. */
const AUSTIN: Named = { address: ATG, names: ["austingriffith.eth", "atg.eth"], avatar: portrait };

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
      return method === "eth_call" && call?.data ? resolveEns(call.data, AUSTIN) : "0x1";
    },
  });
}

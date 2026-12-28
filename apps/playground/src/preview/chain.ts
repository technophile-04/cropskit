import { mockChain } from "@cropskit/testing";
import { type CustomTransport, type Hex, parseEther } from "viem";
import portrait from "./atg.webp?inline";

/** Austin Griffith's, on mainnet too, where both of its names belong to it. */
export const ATG = "0x34aA3F359A9D614239015126635CE7732c18fDF3";

/** Every transfer makes it into a block, after long enough to see that it had to. */
async function minedReceipt([transactionHash]: readonly Hex[]): Promise<unknown> {
  await new Promise((resolve) => setTimeout(resolve, 900));
  return { transactionHash, blockNumber: "0x1", status: "0x1", logs: [] };
}

/** A chain inside this page, where every account has 1.5 ETH. */
export const simulatedChain = (): CustomTransport =>
  mockChain({
    balance: parseEther("1.5"),
    ens: [{ address: ATG, name: "atg.eth", aliases: ["austingriffith.eth"], avatar: portrait }],
    answers: { eth_getTransactionReceipt: minedReceipt },
  });

import { type CustomTransport, custom, type Hex, http, parseEther, toHex } from "viem";
import { mainnet } from "viem/chains";
import atgPortrait from "@/assets/atg.webp?inline";
import vitalikPortrait from "@/assets/vitalik.webp?inline";
import { type Named, resolveEns } from "./ens";

/** Austin Griffith's, on mainnet too: `atg.eth` belongs to it, and it calls itself the other name. */
export const ATG = "0x34aA3F359A9D614239015126635CE7732c18fDF3";
export const VITALIK = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
/** The first two accounts of Hardhat and Anvil. Everyone has their keys, so nobody has a name for them. */
export const LOCAL_ACCOUNT = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
export const PHONE_ACCOUNT = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";

const KNOWN: readonly Named[] = [
  { address: ATG, names: ["austingriffith.eth", "atg.eth"], avatar: atgPortrait },
  { address: VITALIK, names: ["vitalik.eth"], avatar: vitalikPortrait },
  { address: LOCAL_ACCOUNT, names: [] },
  { address: PHONE_ACCOUNT, names: [] },
];

const BALANCE = toHex(parseEther("0.00414"));

type Request = { method: string; params?: unknown };

/** Every transfer makes it into a block, after long enough to see that it had to. */
async function minedReceipt([transactionHash]: readonly unknown[]): Promise<unknown> {
  await new Promise((resolve) => setTimeout(resolve, 900));
  return { transactionHash, blockNumber: "0x1", status: "0x1", logs: [] };
}

/**
 * A chain inside this page, where every account has the same balance. It knows the names that the demo
 * starts with. Any other name that a visitor types is looked up on the real mainnet.
 */
export function demoChain(): CustomTransport {
  let ask: ((request: Request) => Promise<unknown>) | undefined;
  return custom({
    request: async ({ method, params }: Request) => {
      const list: readonly unknown[] = Array.isArray(params) ? params : [];
      if (method === "eth_getBalance") return BALANCE;
      if (method === "eth_getTransactionReceipt") return minedReceipt(list);
      if (method !== "eth_call") return "0x1";
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- what viem sends with this method.
      const { data = "0x" } = (list[0] ?? {}) as { data?: Hex };
      const known = resolveEns(data, KNOWN);
      if (known !== undefined) return known;
      ask ??= http()({ chain: mainnet }).request;
      return ask({ method, params });
    },
  });
}

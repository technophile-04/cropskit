import { type CustomTransport, custom, type Hex, parseEther, toHex } from "viem";
import portrait from "@/assets/vitalik.webp?inline";
import { resolveEns } from "./ens";

export const VITALIK = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
/** The first two accounts of Hardhat and Anvil. Everyone has their keys, so nobody has a name for them. */
export const LOCAL_ACCOUNT = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
export const PHONE_ACCOUNT = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";

const BALANCE = toHex(parseEther("0.00414"));

type Request = { method: string; params?: unknown };

/** A chain inside this page, where every account has the same balance and one of them has a name. */
export function demoChain(): CustomTransport {
  return custom({
    request: async ({ method, params }: Request) => {
      if (method === "eth_getBalance") return BALANCE;
      if (method !== "eth_call") return "0x1";
      const [call]: readonly unknown[] = Array.isArray(params) ? params : [];
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- what viem sends with this method.
      const { data = "0x" } = (call ?? {}) as { data?: Hex };
      return resolveEns(data, { address: VITALIK, name: "vitalik.eth", avatar: portrait });
    },
  });
}

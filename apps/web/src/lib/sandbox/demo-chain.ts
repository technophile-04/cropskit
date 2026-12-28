import { mockChain } from "@cropskit/testing";
import { type CustomTransport, parseEther } from "viem";
import portrait from "@/assets/atg.webp?inline";

export const ATG = "0x34aA3F359A9D614239015126635CE7732c18fDF3";
/** The first two accounts of Hardhat and Anvil. Everyone has their keys, so nobody has a name for them. */
export const LOCAL_ACCOUNT = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
export const PHONE_ACCOUNT = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";

/** A chain inside this page, where every account has the same balance and one of them has a name. */
export const demoChain = (): CustomTransport =>
  mockChain({
    balance: parseEther("0.00414"),
    ens: [{ address: ATG, name: "atg.eth", avatar: portrait }],
  });

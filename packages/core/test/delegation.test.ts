import { getAccountDelegation } from "@cropskit/core/capabilities";
import { createConfig } from "@wagmi/core";
import { custom } from "viem";
import { base, mainnet } from "viem/chains";
import { expect, test } from "vite-plus/test";

const ALICE = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
// The EIP-7702 delegate that MetaMask upgrades accounts to.
const DELEGATE = "0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B";

/** A node that reports this code for any account. */
const node = (code = "0x") =>
  custom({
    request: async ({ method }) => {
      if (method !== "eth_getCode") throw new Error(`Unexpected ${method}`);
      return code;
    },
  });

function appWith(code: { mainnet?: string; base?: string }) {
  return createConfig({
    chains: [mainnet, base],
    transports: { [mainnet.id]: node(code.mainnet), [base.id]: node(code.base) },
  });
}
const on = (code: string, chainId: number = mainnet.id) =>
  getAccountDelegation(appWith({ mainnet: code }), { address: ALICE, chainId });

test("an account without code is an EOA", async () => {
  expect(await on("0x")).toEqual({ kind: "eoa" });
});

test("an account with an EIP-7702 designator is still an EOA, and names its delegate", async () => {
  expect(await on(`0xef0100${DELEGATE.slice(2).toLowerCase()}`)).toEqual({
    kind: "delegated-eoa",
    delegate: DELEGATE,
  });
});

test("the designator counts in any case, unlike in viem 2.58", async () => {
  expect(await on(`0xEF0100${DELEGATE.slice(2).toUpperCase()}`)).toEqual({
    kind: "delegated-eoa",
    delegate: DELEGATE,
  });
});

test.each([
  ["ordinary bytecode", "0x6080604052"],
  ["a designator that is too short", "0xef010063c0c19a"],
  ["a designator with something after it", `0xef0100${DELEGATE.slice(2)}00`],
])("%s belongs to a contract", async (_, code) => {
  expect(await on(code)).toEqual({ kind: "contract" });
});

test("each chain has its own answer", async () => {
  const config = appWith({ base: `0xef0100${DELEGATE.slice(2)}` });
  const kind = async (chainId: number) =>
    (await getAccountDelegation(config, { address: ALICE, chainId })).kind;
  expect([await kind(mainnet.id), await kind(base.id)]).toEqual(["eoa", "delegated-eoa"]);
});

test("rejects for a chain the app does not have", async () => {
  await expect(on("0x", 10)).rejects.toMatchObject({ code: "E_UNSUPPORTED_CHAIN" });
});

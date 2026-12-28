import { mockChain, type MockChainOptions } from "@cropskit/testing";
import {
  decodeFunctionData,
  encodeFunctionResult,
  type Hex,
  multicall3Abi,
  numberToHex,
  toFunctionSelector,
} from "viem";

const MULTICALL = toFunctionSelector("aggregate3((address,bool,bytes)[])");
const BALANCE = toFunctionSelector("getEthBalance(address)");

/** A chain that also answers when `viem` asks it several things at once, as it does by default. */
export function batchingChain(options: MockChainOptions) {
  const chain = mockChain(options)({});

  async function call(data: Hex): Promise<Hex> {
    if (data.startsWith(BALANCE))
      return numberToHex(BigInt(await chain.request({ method: "eth_getBalance" })), { size: 32 });
    if (!data.startsWith(MULTICALL))
      return chain.request({ method: "eth_call", params: [{ data }] });
    const { functionName, args } = decodeFunctionData({ abi: multicall3Abi, data });
    if (functionName !== "aggregate3") throw new Error(`This chain does not know ${functionName}`);
    const [calls] = args;
    const answers = await Promise.all(calls.map(({ callData }) => call(callData)));
    return encodeFunctionResult({
      abi: multicall3Abi,
      functionName: "aggregate3",
      result: answers.map((returnData) => ({ success: true, returnData })),
    });
  }

  return async (method: string, params: readonly [{ data: Hex }]): Promise<unknown> =>
    method === "eth_call" ? call(params[0].data) : chain.request({ method, params });
}

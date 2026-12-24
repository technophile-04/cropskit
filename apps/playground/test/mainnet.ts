import {
  decodeFunctionData,
  encodeAbiParameters,
  encodeFunctionResult,
  type Hex,
  multicall3Abi,
  parseAbiParameters,
  parseEther,
  toFunctionSelector,
} from "viem";
import { type Named, resolveEns } from "../src/preview/ens.ts";

const MULTICALL = toFunctionSelector("aggregate3((address,bool,bytes)[])");

const BALANCE = toFunctionSelector("getEthBalance(address)");

/** What a chain on which only `named` has a name answers, also when `viem` asks it several things at once. */
export function answerCall(data: Hex, named: Named): Hex {
  if (data.startsWith(BALANCE))
    return encodeAbiParameters(parseAbiParameters("uint256"), [parseEther("1.5")]);
  if (!data.startsWith(MULTICALL)) return resolveEns(data, named);
  const { functionName, args } = decodeFunctionData({ abi: multicall3Abi, data });
  if (functionName !== "aggregate3") throw new Error(`This chain does not know ${functionName}`);
  const [calls] = args;
  return encodeFunctionResult({
    abi: multicall3Abi,
    functionName: "aggregate3",
    result: calls.map(({ callData }) => ({
      success: true,
      returnData: answerCall(callData, named),
    })),
  });
}

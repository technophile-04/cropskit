import {
  type Address,
  custom,
  type CustomTransport,
  decodeFunctionData,
  encodeAbiParameters,
  encodeFunctionResult,
  type Hex,
  hexToString,
  numberToHex,
  parseAbi,
  toHex,
  zeroAddress,
} from "viem";
import { packetToBytes } from "viem/ens";
import { rpcError } from "./mock-wallet.ts";

export type MockEnsEntry = {
  /** Address whose reverse lookup returns `name`. */
  address: Address;
  /** Primary ENS name of `address`. */
  name: string;
  /** Other names that lead to the same owner. */
  aliases?: readonly string[];
  /** Who the names belong to. Defaults to `address`. Another address makes `name` a spoofed claim. */
  owner?: Address;
  /** Avatar text record of `name` and `aliases`. */
  avatar?: string;
};

export type MockChainOptions = {
  /** Chain id that the chain reports. Defaults to mainnet. */
  chainId?: number;
  /** What every account has, in wei. Defaults to `0n`. */
  balance?: bigint;
  /** Who has a name. The first entry that matches wins. */
  ens?: readonly MockEnsEntry[];
  /**
   * Answers by method name, such as `eth_getTransactionReceipt`. They get the request's params, may
   * throw what a node would, and win over what this chain does by itself.
   */
  // oxlint-disable-next-line typescript/no-explicit-any -- the params depend on the method.
  answers?: Partial<Record<string, (params: readonly any[]) => unknown>>;
};

type Request = { method: string; params?: unknown };

/** What `viem` asks of ENS's Universal Resolver. */
const RESOLVER = parseAbi([
  "function reverseWithGateways(bytes reverseName, uint256 coinType, string[] gateways) view returns (string, address, address)",
  "function resolveWithGateways(bytes name, bytes data, string[] gateways) view returns (bytes, address)",
]);
const RECORDS = parseAbi([
  "function addr(bytes32 node) view returns (address)",
  "function addr(bytes32 node, uint256 coinType) view returns (bytes)",
  "function text(bytes32 node, string key) view returns (string)",
]);

/** A name as the resolver gets it, in one case so that two of them compare. */
const packetOf = (name: string): string => hexToString(toHex(packetToBytes(name))).toLowerCase();

/** The record that `data` asks of the name `entry` has, encoded as its resolver does. */
function recordOf(entry: MockEnsEntry | undefined, data: Hex): Hex {
  const { functionName, args } = decodeFunctionData({ abi: RECORDS, data });
  if (functionName === "text")
    return encodeAbiParameters(
      [{ type: "string" }],
      [(args[1] === "avatar" && entry?.avatar) || ""],
    );
  // Names lead to an address on mainnet only, so there is nothing for any other coin type.
  if (args.length === 2) return "0x";
  return encodeAbiParameters(
    [{ type: "address" }],
    [entry ? (entry.owner ?? entry.address) : zeroAddress],
  );
}

/** Answers `data` as the Universal Resolver does on a chain where only `ens` have names. */
function resolveEns(ens: readonly MockEnsEntry[], data: Hex): Hex {
  const { functionName, args } = decodeFunctionData({ abi: RESOLVER, data });
  if (functionName === "reverseWithGateways") {
    const entry = ens.find(({ address }) => address.toLowerCase() === args[0].toLowerCase());
    return encodeFunctionResult({
      abi: RESOLVER,
      functionName,
      result: [entry?.name ?? "", zeroAddress, zeroAddress],
    });
  }
  const asked = hexToString(args[0]).toLowerCase();
  const entry = ens.find(({ name, aliases = [] }) =>
    [name, ...aliases].some((each) => packetOf(each) === asked),
  );
  return encodeFunctionResult({
    abi: RESOLVER,
    functionName,
    result: [recordOf(entry, args[1]), zeroAddress],
  });
}

/**
 * A deterministic chain for tests, as a `viem` transport that never touches the network. It answers
 * plain requests and no multicall, so set `batch: { multicall: false }` in the app's config.
 */
export function mockChain(options: MockChainOptions = {}): CustomTransport {
  const { chainId = 1, balance = 0n, ens = [], answers } = options;

  async function request({ method, params }: Request): Promise<unknown> {
    const list = Array.isArray(params) ? params : [];
    const answer = answers?.[method];
    if (answer) return answer(list);
    switch (method) {
      case "eth_chainId":
        return numberToHex(chainId);
      case "eth_getBalance":
        return numberToHex(balance);
      case "eth_call":
        try {
          return resolveEns(ens, list[0].data);
        } catch (cause) {
          throw Object.assign(
            rpcError(
              4200,
              "The mock chain answers no contract but ENS. Set `batch: { multicall: false }` in the config, or script `eth_call` in `answers`.",
            ),
            { cause },
          );
        }
    }
    throw rpcError(4200, `The mock chain does not support ${method}. Script it in \`answers\`.`);
  }

  // Nothing here gets better by asking again.
  return custom({ request }, { retryCount: 0 });
}

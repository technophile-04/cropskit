import {
  type Address,
  type Chain,
  custom,
  type CustomTransport,
  decodeFunctionData,
  encodeAbiParameters,
  encodeErrorResult,
  encodeFunctionResult,
  getAddress,
  type Hex,
  hexToString,
  multicall3Abi,
  numberToHex,
  parseAbi,
  toFunctionSelector,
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
  /**
   * Who the names lead to. Defaults to `address`. With another address, the reverse lookup still
   * returns `name`, as a resolver would that does not verify it. ENS's own does. Use it to test that
   * your app looks the name up itself before it shows it.
   */
  owner?: Address;
  /** Avatar of `name` and `aliases`. Use a `data:` URI: `viem` sends a request for any other. */
  avatar?: string;
};

export type MockChainOptions = {
  /** Chain id that the chain reports. Defaults to that of the client's chain, then to mainnet. */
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
type Call = { to?: Address; data?: Hex };
/** An entry as the resolver compares it: addresses with their checksum, and names as packets. */
type Named = Pick<MockEnsEntry, "address" | "name" | "avatar"> & {
  owner: Address;
  packets: readonly string[];
};

/** Coin type of Ethereum in ENS, by SLIP-44. */
const ETHEREUM = 60n;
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

/** Whether `data` calls one of the functions of `abi`. */
const calls = (abi: typeof RESOLVER | typeof RECORDS | typeof multicall3Abi, data: Hex): boolean =>
  abi.some((item) => item.type === "function" && toFunctionSelector(item) === data.slice(0, 10));

/** A DNS packet in one case, so that two of them compare. */
const packetOf = (packet: Hex): string => hexToString(packet).toLowerCase();

const readEntry = ({
  address,
  name,
  aliases = [],
  owner = address,
  avatar,
}: MockEnsEntry): Named => ({
  address: getAddress(address),
  name,
  owner: getAddress(owner),
  packets: [name, ...aliases].map((each) => packetOf(toHex(packetToBytes(each)))),
  ...(avatar !== undefined && { avatar }),
});

/** The record that `data` asks of the name `entry` has, encoded as its resolver does. */
function recordOf(entry: Named | undefined, data: Hex): Hex {
  // Nobody has any other record.
  if (!calls(RECORDS, data)) return "0x";
  const { functionName, args } = decodeFunctionData({ abi: RECORDS, data });
  if (functionName === "text")
    return encodeAbiParameters(
      [{ type: "string" }],
      [(args[1] === "avatar" && entry?.avatar) || ""],
    );
  if (args.length === 1)
    return encodeAbiParameters([{ type: "address" }], [entry?.owner ?? zeroAddress]);
  return encodeAbiParameters(
    [{ type: "bytes" }],
    [entry && args[1] === ETHEREUM ? entry.owner : "0x"],
  );
}

/** Answers `data` as the Universal Resolver does on a chain where only `ens` have names. */
function resolveEns(ens: readonly Named[], data: Hex): Hex {
  const { functionName, args } = decodeFunctionData({ abi: RESOLVER, data });
  if (functionName === "reverseWithGateways") {
    const [address, coinType] = args;
    const entry = ens.find((each) => each.address.toLowerCase() === address.toLowerCase());
    return encodeFunctionResult({
      abi: RESOLVER,
      functionName,
      result: [(coinType === ETHEREUM && entry?.name) || "", zeroAddress, zeroAddress],
    });
  }
  const asked = packetOf(args[0]);
  const entry = ens.find(({ packets }) => packets.includes(asked));
  return encodeFunctionResult({
    abi: RESOLVER,
    functionName,
    result: [recordOf(entry, args[1]), zeroAddress],
  });
}

/** Whether a call to `to` reaches this contract. A chain that does not list it cannot tell. */
function reaches(
  chain: Chain | undefined,
  contract: "ensUniversalResolver" | "multicall3",
  to: Address | undefined,
): boolean {
  const address = chain?.contracts?.[contract]?.address;
  return !to || !address || to.toLowerCase() === address.toLowerCase();
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * A deterministic chain for tests, as a `viem` transport that never touches the network. It answers
 * for its id, balances and ENS, one at a time or in a multicall. Anything else needs `answers`.
 */
export function mockChain(options: MockChainOptions = {}): CustomTransport {
  const { balance = 0n, answers } = options;
  const ens = (options.ens ?? []).map(readEntry);

  return (parameters) => {
    const { chain } = parameters;

    async function multicall(data: Hex, block: unknown): Promise<Hex> {
      const { functionName, args } = decodeFunctionData({ abi: multicall3Abi, data });
      if (functionName === "getEthBalance") {
        const wei = await request({ method: "eth_getBalance", params: [args[0], block] });
        return numberToHex(BigInt(String(wei)), { size: 32 });
      }
      if (functionName !== "aggregate3") return unknownCall();
      const result = await Promise.all(
        args[0].map(async ({ target, allowFailure, callData }) => {
          try {
            return { success: true, returnData: await call({ to: target, data: callData }, block) };
          } catch (error) {
            if (!allowFailure) throw error;
            // What a contract reverts with, so that the app gets to read the reason.
            const reason = encodeErrorResult({
              abi: parseAbi(["error Error(string)"]),
              args: [messageOf(error)],
            });
            return { success: false, returnData: reason };
          }
        }),
      );
      return encodeFunctionResult({ abi: multicall3Abi, functionName, result });
    }

    async function call({ to, data = "0x" }: Call, block: unknown): Promise<Hex> {
      if (calls(RESOLVER, data) && reaches(chain, "ensUniversalResolver", to))
        return resolveEns(ens, data);
      if (calls(multicall3Abi, data) && reaches(chain, "multicall3", to))
        return multicall(data, block);
      return unknownCall();
    }

    async function request({ method, params }: Request): Promise<unknown> {
      const list = Array.isArray(params) ? params : [];
      const answer = answers?.[method];
      if (answer) return answer(list);
      switch (method) {
        case "eth_chainId":
          return numberToHex(options.chainId ?? chain?.id ?? 1);
        case "eth_getBalance":
          return numberToHex(balance);
        case "eth_call":
          return call(list[0], list[1]);
      }
      throw rpcError(4200, `The mock chain does not support ${method}. Script it in \`answers\`.`);
    }

    // Nothing here gets better by asking again.
    return custom({ request }, { retryCount: 0 })(parameters);
  };
}

function unknownCall(): never {
  throw rpcError(
    4200,
    "The mock chain answers no contract but ENS and multicall. Script `eth_call` in `answers`.",
  );
}

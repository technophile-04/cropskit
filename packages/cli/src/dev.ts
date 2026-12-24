import { connectLocalNode, type JsonRpcRequest, LocalNodeError } from "@cropskit/dev/local-node";
import { Failure, usage } from "./failure.ts";
import type { Outcome } from "./outcome.ts";
import { rpcTo } from "./rpc.ts";

export type DevOptions = {
  rpc?: string | undefined;
  address?: string | undefined;
  amount?: string | undefined;
};

/** `balance` is in ETH, with all of its decimals. */
type Account = { address: string; balance: string };

const DEFAULT_RPC = "http://127.0.0.1:8545";
const DECIMALS = 18;

function parseEth(amount: string): bigint {
  const [, whole = "", fraction = ""] = /^(\d+)(?:\.(\d{1,18}))?$/.exec(amount) ?? [];
  if (whole === "") throw usage(`"${amount}" is not an amount of ETH, such as 10 or 0.5.`);
  return BigInt(whole + fraction.padEnd(DECIMALS, "0"));
}

function formatEth(wei: bigint): string {
  const digits = wei.toString().padStart(DECIMALS + 1, "0");
  const fraction = digits.slice(-DECIMALS).replace(/0+$/, "");
  return digits.slice(0, -DECIMALS) + (fraction && `.${fraction}`);
}

function parseAddress(address: string): string {
  if (!/^0x[0-9a-f]{40}$/i.test(address))
    throw usage(`"${address}" is not an address: 0x and 40 hex digits.`);
  return address;
}

const balanceOf = async (request: JsonRpcRequest, address: string): Promise<bigint> =>
  BigInt(String(await request({ method: "eth_getBalance", params: [address, "latest"] })));

const accountOf = async (request: JsonRpcRequest, address: string): Promise<Account> => ({
  address,
  balance: formatEth(await balanceOf(request, address)),
});

const line = ({ address, balance }: Account): string => `${address}  ${balance} ETH`;

const COMMANDS = ["status", "accounts", "fund", "impersonate", "reset"] as const;

/** `cropskit dev`: looks at a local chain and changes it, on Anvil and Hardhat alike. */
export async function dev(command: string | undefined, options: DevOptions): Promise<Outcome> {
  const known = COMMANDS.find((name) => name === command);
  if (!known) throw usage(`\`cropskit dev\` takes one of: ${COMMANDS.join(", ")}.`);
  const rpc = options.rpc ?? DEFAULT_RPC;
  if (!/^https?:\/\//.test(rpc) || !URL.canParse(rpc))
    throw usage(`"${rpc}" is not an HTTP URL, such as ${DEFAULT_RPC}.`);
  const address = options.address === undefined ? undefined : parseAddress(options.address);
  const amount = parseEth(options.amount ?? "10");
  try {
    return await run(known, { rpc, address, amount });
  } catch (error) {
    if (error instanceof LocalNodeError)
      throw new Failure(error.code, error.message, error.remediation, { cause: error });
    if (error instanceof Failure) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    const remediation = "Look at the output of the node for the reason.";
    throw new Failure("E_RPC_FAILED", reason, remediation, { cause: error });
  }
}

async function run(
  command: (typeof COMMANDS)[number],
  { rpc, address, amount }: { rpc: string; address: string | undefined; amount: bigint },
): Promise<Outcome> {
  const request = rpcTo(rpc);
  if (!address && (command === "fund" || command === "impersonate"))
    throw usage(`\`cropskit dev ${command}\` needs --address <address>.`);
  const local = await connectLocalNode(request);

  if (address) {
    if (command === "fund")
      await local.setBalance(address, (await balanceOf(request, address)) + amount);
    if (command === "impersonate") await local.impersonate(address);
    if (command === "reset") {
      await local.stopImpersonating(address);
      await local.setBalance(address, 0n);
    }
  } else if (command === "reset") {
    await local.reset();
  }

  const [chainId, blockNumber] = await Promise.all(
    ["eth_chainId", "eth_blockNumber"].map(async (method) => Number(await request({ method }))),
  );
  const node = { rpc, kind: local.kind, chainId, blockNumber };
  const lines = [`${node.kind} at ${rpc}, chain ${chainId}, block ${blockNumber}`];

  if (command === "accounts") {
    const listed: unknown = await request({ method: "eth_accounts" });
    const accounts = await Promise.all(
      (Array.isArray(listed) ? listed : []).map((of) => accountOf(request, String(of))),
    );
    return { ok: true, data: { node, accounts }, text: [...lines, ...accounts.map(line)] };
  }
  if (!address) return { ok: true, data: { node }, text: lines };
  const account = await accountOf(request, address);
  return { ok: true, data: { node, account }, text: [...lines, line(account)] };
}

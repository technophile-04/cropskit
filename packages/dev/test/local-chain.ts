/**
 * Local chains to test against: a stand-in that needs nothing installed, and the real Anvil. What the
 * stand-in says was recorded from anvil 1.5.1, hardhat 2.30.0 and hardhat 3.25.0.
 */
import { spawn, spawnSync } from "node:child_process";
import { createServer, type Server } from "node:http";

export type NodeKind = "anvil" | "hardhat2" | "hardhat3" | "other";
export type StandIn = {
  url: string;
  /** Every method that was called, in order, with its params. */
  calls: { method: string; params: unknown[] }[];
  /** Answers a method differently, until the node stops. */
  answers: Record<string, (params: unknown[]) => unknown>;
  stop: () => Promise<void>;
};

const VERSIONS: Record<NodeKind, string> = {
  anvil: "anvil/v1.5.1",
  hardhat2: "HardhatNetwork/2.30.0/@nomicfoundation/edr/0.3.8",
  hardhat3: "HardhatNetwork/3.25.0/@nomicfoundation/edr/0.3.8",
  other: "Geth/v1.16.7-stable/linux-amd64/go1.25.1",
};
export const ACCOUNTS = [
  "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266",
  "0x70997970c51812dc3a010c7d01b50e0d17dc79c8",
];
const TEN_THOUSAND_ETH = 10_000n * 10n ** 18n;

export const rpcError = (code: number, message: string): Error =>
  Object.assign(new Error(message), { code });
const hex = (value: bigint | number): string => `0x${value.toString(16)}`;

const lower = (value: unknown): string => String(value).toLowerCase();

/** A node that keeps balances and knows who it may send for, and has no EVM. */
function createNode(kind: NodeKind, answers: StandIn["answers"]) {
  let balances: Map<string, bigint>;
  let impersonated: Set<string>;
  const reset = (): void => {
    balances = new Map(ACCOUNTS.map((account) => [account, TEN_THOUSAND_ETH]));
    impersonated = new Set();
  };
  reset();
  let sent = 0;
  const done = kind === "anvil" ? null : true;

  const eth: StandIn["answers"] = {
    web3_clientVersion: () => VERSIONS[kind],
    eth_chainId: () => hex(kind === "other" ? 1 : 31_337),
    eth_blockNumber: () => hex(sent),
    eth_accounts: () => (kind === "other" ? [] : [...ACCOUNTS, ...impersonated]),
    eth_getBalance: ([account]) => hex(balances.get(lower(account)) ?? 0n),
    eth_sendTransaction([tx]) {
      const from = lower(Object(tx).from);
      if (!ACCOUNTS.includes(from) && !impersonated.has(from))
        throw kind === "anvil"
          ? rpcError(-32_602, "No Signer available")
          : rpcError(-32_000, `Unknown account ${from}`);
      sent += 1;
      return `0x${sent.toString(16).padStart(64, "0")}`;
    },
  };
  const control: StandIn["answers"] = {
    setBalance([account, wei]) {
      balances.set(lower(account), BigInt(String(wei)));
      return done;
    },
    impersonateAccount([account]) {
      impersonated.add(lower(account));
      return done;
    },
    stopImpersonatingAccount([account]) {
      impersonated.delete(lower(account));
      return done;
    },
    ...(kind !== "hardhat3" && {
      reset() {
        reset();
        return done;
      },
    }),
  };
  const only: StandIn["answers"] =
    kind === "anvil"
      ? { anvil_nodeInfo: () => ({ forkConfig: { forkUrl: null, forkBlockNumber: null } }) }
      : kind === "other"
        ? {}
        : { hardhat_metadata: () => ({ chainId: 31_337 }) };

  return (method: string, params: unknown[]): unknown => {
    const [prefix, name = ""] = method.split("_");
    const own = kind.replace(/\d/, "") === prefix ? control[name] : undefined;
    const answer = answers[method] ?? eth[method] ?? only[method] ?? own;
    if (answer) return answer(params);
    throw kind === "anvil"
      ? rpcError(-32_601, "Method not found")
      : rpcError(-32_004, `Method ${method} is not supported`);
  };
}

async function listen(server: Server): Promise<string> {
  await new Promise<void>((ready) => void server.listen(0, "127.0.0.1", ready));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("The node has no port.");
  return `http://127.0.0.1:${address.port}`;
}

/** Starts a stand-in for a node, speaking JSON-RPC over HTTP. */
export async function startStandIn(kind: NodeKind): Promise<StandIn> {
  const calls: StandIn["calls"] = [];
  const answers: StandIn["answers"] = {};
  const node = createNode(kind, answers);
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk: Buffer) => void (body += chunk.toString()));
    request.on("end", async () => {
      const { id, method, params = [] } = JSON.parse(body);
      calls.push({ method, params });
      const reply = await (async () => ({ result: await node(method, params) }))().catch(
        (error: Error & { code?: number }) => ({
          error: { code: error.code ?? -32_603, message: error.message },
        }),
      );
      response.setHeader("content-type", "application/json");
      // The Dev Wallet tests call it from a page.
      response.setHeader("access-control-allow-origin", "*");
      response.end(JSON.stringify({ jsonrpc: "2.0", id, ...reply }));
    });
  });
  const url = await listen(server);
  return {
    url,
    calls,
    answers,
    stop: async () => {
      server.closeAllConnections();
      await new Promise((closed) => server.close(closed));
    },
  };
}

/** Whether this machine has Foundry. Tests of the real thing are skipped without it. */
export const hasAnvil: boolean = spawnSync("anvil", ["--version"]).status === 0;

/** Starts a real Anvil on a free port. */
export async function startAnvil(
  ...args: string[]
): Promise<{ url: string; stop: () => Promise<void> }> {
  const child = spawn("anvil", ["--port", "0", ...args]);
  const url = await new Promise<string>((resolve, reject) => {
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => {
      output += chunk.toString();
      const [, address] = /Listening on (\S+)/.exec(output) ?? [];
      if (address) resolve(`http://${address}`);
    });
    child.once("exit", () => reject(new Error(`anvil stopped\n${output}`)));
  });
  return {
    url,
    stop: async () => {
      const exited = new Promise((resolve) => child.once("exit", resolve));
      child.kill();
      await exited;
    },
  };
}

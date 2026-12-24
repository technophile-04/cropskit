import { connectLocalNode, type LocalNode } from "@cropskit/dev/local-node";
import { describe, expect, onTestFinished, test } from "vite-plus/test";
import { hasAnvil, type NodeKind, rpcError, startAnvil, startStandIn } from "./local-chain.ts";

const STRANGER = "0x1111111111111111111111111111111111111111";
const ONE_ETH = 10n ** 18n;

type Request = Parameters<typeof connectLocalNode>[0];

const requestTo =
  (url: string): Request =>
  async ({ method, params = [] }) => {
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
    const headers = { "content-type": "application/json" };
    const { result, error } = await (await fetch(url, { method: "POST", headers, body })).json();
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
    return result;
  };

async function standIn(kind: NodeKind) {
  const node = await startStandIn(kind);
  onTestFinished(node.stop);
  return { ...node, request: requestTo(node.url) };
}
const send = (request: Request, from: string): Promise<unknown> =>
  request({ method: "eth_sendTransaction", params: [{ from, to: from }] });
const failureOf = (work: Promise<unknown>): Promise<unknown> =>
  work.then(
    () => undefined,
    (error: unknown) => error,
  );

/** What a Dev Wallet needs from a chain, on any node that has it. */
async function drive(node: LocalNode, request: Request): Promise<void> {
  await node.setBalance(STRANGER, 5n * ONE_ETH);
  expect(BigInt(String(await request({ method: "eth_getBalance", params: [STRANGER, "latest"] })))) //
    .toBe(5n * ONE_ETH);
  await expect(send(request, STRANGER)).rejects.toThrow();
  await node.impersonate(STRANGER);
  await expect(send(request, STRANGER)).resolves.toMatch(/^0x[0-9a-f]{64}$/);
  await node.stopImpersonating(STRANGER);
  await expect(send(request, STRANGER)).rejects.toThrow();
}

describe("a local node", () => {
  test.each([
    ["anvil", "anvil"],
    ["hardhat2", "hardhat"],
    ["hardhat3", "hardhat"],
  ] as const)("%s is told apart, and driven by its own methods", async (kind, expected) => {
    const { request, calls } = await standIn(kind);
    const node = await connectLocalNode(request);
    expect(node.kind).toBe(expected);
    await drive(node, request);
    const controls = calls
      .map(({ method }) => method)
      .filter((method) => !/^(eth|web3)_/.test(method));
    expect(new Set(controls.map((method) => method.split("_")[0]))).toEqual(new Set([expected]));
  });

  test.each(["anvil", "hardhat2"] as const)("%s starts over on reset", async (kind) => {
    const { request } = await standIn(kind);
    const node = await connectLocalNode(request);
    await node.setBalance(STRANGER, ONE_ETH);
    await node.reset();
    await expect(request({ method: "eth_getBalance", params: [STRANGER, "latest"] })).resolves.toBe(
      "0x0",
    );
  });

  test("is found by its methods when it hides its name", async () => {
    for (const [kind, expected] of [
      ["anvil", "anvil"],
      ["hardhat3", "hardhat"],
    ] as const) {
      const { request, answers } = await standIn(kind);
      answers["web3_clientVersion"] = () => {
        throw rpcError(-32_601, "Method not found");
      };
      await expect(connectLocalNode(request)).resolves.toMatchObject({ kind: expected });
    }
  });

  test("is not what any other node is", async () => {
    const { request } = await standIn("other");
    expect(await failureOf(connectLocalNode(request))).toMatchObject({
      name: "LocalNodeError",
      code: "E_NOT_LOCAL_NODE",
      message: expect.stringContaining("Geth/v1.16.7"),
      remediation: expect.stringContaining("anvil"),
    });
  });

  test("leaves a connection that failed to whoever made it", async () => {
    const down = new TypeError("fetch failed");
    expect(await failureOf(connectLocalNode(() => Promise.reject(down)))).toBe(down);
  });

  test("keeps the fork of an Anvil that has one, which a plain reset would drop", async () => {
    const { request, answers, calls } = await standIn("anvil");
    answers["anvil_nodeInfo"] = () => ({
      forkConfig: { forkUrl: "https://rpc.example", forkBlockNumber: 123 },
    });
    await (await connectLocalNode(request)).reset();
    expect(calls.at(-1)).toEqual({
      method: "anvil_reset",
      params: [{ forking: { jsonRpcUrl: "https://rpc.example", blockNumber: 123 } }],
    });
  });

  test("is not reset where that would lose the fork, or is not possible", async () => {
    const forked = await standIn("hardhat2");
    forked.answers["hardhat_metadata"] = () => ({ forkedNetwork: { forkBlockNumber: 1 } });
    const three = await standIn("hardhat3");
    for (const { request, calls } of [forked, three]) {
      const node = await connectLocalNode(request);
      expect(await failureOf(node.reset())).toMatchObject({
        code: "E_RESET_UNSUPPORTED",
        remediation: expect.stringContaining("Restart"),
      });
      expect(calls.filter(({ method }) => method === "hardhat_setBalance")).toEqual([]);
    }
    expect(forked.calls.map(({ method }) => method)).not.toContain("hardhat_reset");
  });

  test("passes on what the node said when it would not reset", async () => {
    const node = await connectLocalNode((await standIn("hardhat3")).request);
    expect(await failureOf(node.reset())).toMatchObject({ cause: { code: -32_004 } });
  });
});

describe.runIf(hasAnvil)("a real Anvil", () => {
  test("does what the stand-in does", async () => {
    const { url, stop } = await startAnvil();
    onTestFinished(stop);
    const request = requestTo(url);
    const node = await connectLocalNode(request);
    expect(node.kind).toBe("anvil");
    await drive(node, request);
    await node.reset();
    await expect(request({ method: "eth_getBalance", params: [STRANGER, "latest"] })).resolves.toBe(
      "0x0",
    );
  });

  test("keeps its fork through a reset", async () => {
    const origin = await startAnvil();
    onTestFinished(origin.stop);
    await requestTo(origin.url)({ method: "anvil_setBalance", params: [STRANGER, "0x5"] });
    const fork = await startAnvil("--fork-url", origin.url);
    onTestFinished(fork.stop);
    const request = requestTo(fork.url);
    const node = await connectLocalNode(request);
    await node.setBalance(STRANGER, 9n);
    await node.reset();
    await expect(request({ method: "anvil_nodeInfo" })).resolves.toMatchObject({
      forkConfig: { forkUrl: origin.url },
    });
    await expect(request({ method: "eth_getBalance", params: [STRANGER, "latest"] })).resolves.toBe(
      "0x5",
    );
  });
});

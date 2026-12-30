// @vitest-environment jsdom
import {
  getAtomicStatus,
  getMergedCapabilities,
  sendAtomicCalls,
} from "@cropskit/core/capabilities";
import { devWallet, type DevWalletOptions } from "@cropskit/dev";
import {
  connect,
  type Connector,
  createConfig,
  createStorage,
  getCallsStatus,
  sendCalls,
  sendTransaction,
  signMessage,
  waitForCallsStatus,
} from "@wagmi/core";
import {
  createTestClient,
  type Hex,
  http,
  numberToHex,
  parseEther,
  publicActions,
  verifyMessage,
} from "viem";
import { foundry, mainnet } from "viem/chains";
import { beforeAll, beforeEach, describe, expect, onTestFinished, test } from "vite-plus/test";
import { hasAnvil, rpcError, startAnvil, startStandIn, type StandIn } from "./local-chain.ts";

const ALICE = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const ALICE_ADDRESS = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const BOB = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const STRANGER = "0x1111111111111111111111111111111111111111";
/** Deploys a contract that reverts whenever it is called. */
const REVERTING_CONTRACT = "0x6460006000fd6000526005601bf3";

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});

/** An app that is connected to a Dev Wallet on the node at `url`. */
async function app(url: string, options: DevWalletOptions = { privateKey: ALICE }) {
  const config = createConfig({
    chains: [foundry, mainnet],
    connectors: [devWallet(options)],
    transports: { [foundry.id]: http(url), [mainnet.id]: http(url) },
    storage: createStorage({ storage: window.localStorage }),
    pollingInterval: 50,
  });
  const [connector]: readonly Connector[] = config.connectors;
  if (!connector) throw new Error("The app has no connector.");
  await connect(config, { connector });
  const provider: any = await connector.getProvider();
  const request = (method: string, ...params: unknown[]): Promise<any> =>
    provider.request({ method, params });
  return { config, request };
}
const codeOf = (work: Promise<unknown>): Promise<unknown> =>
  work.then(
    () => "resolved",
    (error: { code?: unknown }) => error.code,
  );

describe("batches of calls (EIP-5792)", () => {
  let node: StandIn;
  beforeEach(async () => {
    node = await startStandIn("anvil");
    onTestFinished(node.stop);
  });
  const batch = (more: object = {}) => ({
    version: "2.0.0",
    chainId: numberToHex(foundry.id),
    from: ALICE_ADDRESS,
    atomicRequired: false,
    calls: [{ to: BOB, value: "0x1" }],
    ...more,
  });

  test("are never atomic, and the wallet says so for its own chains only", async () => {
    const { config, request } = await app(node.url);
    await expect(request("wallet_getCapabilities", ALICE_ADDRESS)).resolves.toEqual({
      "0x7a69": { atomic: { status: "unsupported" } },
    });
    await expect(request("wallet_getCapabilities", ALICE_ADDRESS, ["0x1"])).resolves.toEqual({});
    expect(getAtomicStatus(await getMergedCapabilities(config))).toBe("unsupported");
  });

  test("are refused with 5760 when they have to be atomic, and nothing is sent", async () => {
    const { config, request } = await app(node.url);
    expect(await codeOf(request("wallet_sendCalls", batch({ atomicRequired: true })))).toBe(5760);
    const calls = [{ to: BOB, value: 1n }] as const;
    await expect(sendCalls(config, { calls, forceAtomic: true })).rejects.toThrow();
    await expect(sendAtomicCalls(config, { calls })).rejects.toMatchObject({
      code: "E_ATOMIC_UNSUPPORTED",
    });
    expect(node.calls.map(({ method }) => method)).not.toContain("eth_sendRawTransaction");
  });

  test.each([
    ["another account", { from: BOB }, 4100],
    ["a chain the wallet is not for", { chainId: "0x1" }, 5710],
    ["a capability it has to have", { capabilities: { paymasterService: { url: "x" } } }, 5700],
    ["a capability of one call", { calls: [{ to: BOB, capabilities: { gasLimit: {} } }] }, 5700],
  ])("are refused for %s", async (_, more, code) => {
    const { request } = await app(node.url);
    expect(await codeOf(request("wallet_sendCalls", batch(more)))).toBe(code);
    expect(node.calls.map(({ method }) => method)).not.toContain("eth_sendRawTransaction");
  });

  test("are refused in words that fit a wallet with a name of the app's own", async () => {
    const { request } = await app(node.url, { privateKey: ALICE, name: "Burner" });
    const refused = [
      { atomicRequired: true },
      { from: BOB },
      { capabilities: { paymasterService: { url: "x" } } },
    ];
    for (const more of refused) {
      const reason = await request("wallet_sendCalls", batch(more)).then(() => "sent", String);
      expect(reason).toMatch(/This wallet/);
      expect(reason).not.toContain("Dev Wallet");
    }
  });

  test("are refused when not even the first call can be sent, and can then be retried", async () => {
    const { request } = await app(node.url, { impersonateAddress: STRANGER });
    const calls = batch({ from: STRANGER, id: "0x01" });
    node.answers["eth_sendTransaction"] = () => {
      throw rpcError(3, "execution reverted");
    };
    await expect(request("wallet_sendCalls", calls)).rejects.toThrow("execution reverted");
    delete node.answers["eth_sendTransaction"];
    await expect(request("wallet_sendCalls", calls)).resolves.toEqual({ id: "0x01" });
  });

  test("take their id before anything is sent, so a second one with it cannot be sent too", async () => {
    const { request } = await app(node.url, { impersonateAddress: STRANGER });
    const calls = batch({ from: STRANGER, id: "0x02" });
    const outcomes = await Promise.all(
      [1, 2].map(() => codeOf(request("wallet_sendCalls", calls))),
    );
    // Either of them can be the first to get through.
    expect(new Set(outcomes)).toEqual(new Set(["resolved", 5720]));
    expect(node.calls.filter(({ method }) => method === "eth_sendTransaction")).toHaveLength(1);
  });

  test("are sent for an impersonated account also after the node has started over", async () => {
    const { request } = await app(node.url, { impersonateAddress: STRANGER });
    const send = () => request("eth_sendTransaction", { from: STRANGER, to: BOB, value: "0x1" });
    await expect(send()).resolves.toMatch(/^0x/);
    await fetch(node.url, {
      method: "POST",
      body: JSON.stringify({ id: 1, method: "anvil_reset", params: [] }),
    });
    await expect(send()).resolves.toMatch(/^0x/);
  });

  test("have a status only if this wallet knows them", async () => {
    const { request } = await app(node.url);
    expect(await codeOf(request("wallet_getCallsStatus", "0x1234"))).toBe(5730);
  });
});

describe.runIf(hasAnvil)("on a real Anvil", () => {
  let url: string;
  beforeAll(async () => {
    const anvil = await startAnvil();
    ({ url } = anvil);
    return anvil.stop;
  });
  const chain = () =>
    createTestClient({ mode: "anvil", chain: foundry, transport: http(url) }).extend(publicActions);

  test("sends a transaction and signs a message without a prompt", async () => {
    const { config } = await app(url);
    const before = await chain().getBalance({ address: BOB });
    const hash = await sendTransaction(config, { to: BOB, value: parseEther("1") });
    await expect(chain().waitForTransactionReceipt({ hash })).resolves.toMatchObject({
      status: "success",
      from: ALICE_ADDRESS.toLowerCase(),
    });
    await expect(chain().getBalance({ address: BOB })).resolves.toBe(before + parseEther("1"));

    const signature = await signMessage(config, { message: "hello" });
    await expect(
      verifyMessage({ address: ALICE_ADDRESS, message: "hello", signature }),
    ).resolves.toBe(true);
  });

  test("runs a batch in order, each call after the one before it", async () => {
    const { config } = await app(url);
    const { id } = await sendCalls(config, {
      calls: [1n, 2n, 3n].map((value) => ({ to: STRANGER, value }) as const),
    });
    const {
      status,
      statusCode,
      atomic,
      receipts = [],
      chainId,
    } = await waitForCallsStatus(config, {
      id,
      pollingInterval: 50,
    });
    expect({ status, statusCode, atomic, chainId }).toEqual({
      status: "success",
      statusCode: 200,
      atomic: false,
      chainId: foundry.id,
    });
    const blocks = receipts.map(({ blockNumber }) => blockNumber);
    expect(new Set(blocks).size).toBe(3);
    expect(blocks).toEqual(blocks.toSorted((a, b) => Number(a - b)));
    await expect(chain().getBalance({ address: STRANGER })).resolves.toBe(6n);
  });

  test("stops a batch at the first call that fails, and says that part of it happened", async () => {
    const { config, request } = await app(url);
    const deployment = await sendTransaction(config, { data: REVERTING_CONTRACT });
    const { contractAddress } = await chain().waitForTransactionReceipt({ hash: deployment });
    if (!contractAddress) throw new Error("Nothing was deployed.");
    const target = "0x2222222222222222222222222222222222222222";
    const { id } = await sendCalls(config, {
      calls: [{ to: target, value: 1n }, { to: contractAddress }, { to: target, value: 1n }],
    });
    await expect
      .poll(async () => (await getCallsStatus(config, { id })).statusCode, { timeout: 5_000 })
      .toBe(600);
    await expect(chain().getBalance({ address: target })).resolves.toBe(1n);
    // The id that an app chose itself is taken now.
    const again = { version: "2.0.0", chainId: "0x7a69", atomicRequired: false, id };
    expect(await codeOf(request("wallet_sendCalls", { ...again, calls: [{ to: target }] }))).toBe(
      5720,
    );
  });

  test("reports a batch as pending until the chain has all of it", async () => {
    const { config, request } = await app(url);
    await chain().setAutomine(false);
    onTestFinished(async () => {
      await chain().setAutomine(true);
    });
    const id: Hex = "0xabcdef";
    const calls = [
      { to: BOB, value: "0x1" },
      { to: BOB, value: "0x1" },
    ];
    await expect(
      request("wallet_sendCalls", {
        version: "2.0.0",
        chainId: "0x7a69",
        atomicRequired: false,
        id,
        calls,
      }),
    ).resolves.toEqual({ id });
    const statusOf = async () => (await getCallsStatus(config, { id })).statusCode;
    expect(await statusOf()).toBe(100);
    await chain().mine({ blocks: 1 });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(await statusOf()).toBe(100);
    await chain().setAutomine(true);
    await chain().mine({ blocks: 1 });
    await expect
      .poll(
        async () => {
          await chain().mine({ blocks: 1 });
          return statusOf();
        },
        { timeout: 5_000 },
      )
      .toBe(200);
  });

  test("acts as any account, without its key", async () => {
    const whale = "0x3333333333333333333333333333333333333333";
    await chain().setBalance({ address: whale, value: parseEther("1") });
    const { config } = await app(url, { impersonateAddress: whale });
    const hash = await sendTransaction(config, { to: BOB, value: 1n });
    await expect(chain().waitForTransactionReceipt({ hash })).resolves.toMatchObject({
      status: "success",
      from: whale,
    });
    const { id } = await sendCalls(config, { calls: [{ to: BOB, value: 1n }] });
    await expect(waitForCallsStatus(config, { id, pollingInterval: 50 })).resolves.toMatchObject({
      statusCode: 200,
    });
    // The node has no key for it either.
    await expect(signMessage(config, { message: "hello" })).rejects.toThrow("has no key");
  });
});

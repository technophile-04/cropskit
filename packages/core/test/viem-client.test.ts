import { viemClientToEip1193 } from "@cropskit/core/session";
import {
  createClient,
  createWalletClient,
  custom,
  type EIP1193Provider,
  type Hex,
  numberToHex,
  parseTransaction,
  recoverTransactionAddress,
  verifyMessage,
  verifyTypedData,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base, mainnet } from "viem/chains";
import { describe, expect, test, vi } from "vite-plus/test";

// The first account of Hardhat and Anvil.
const account = privateKeyToAccount(
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
);
const BOB = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";

/** A chain's RPC node, and what it was asked. */
function node(chainId: number) {
  const requests: { method: string; params?: unknown }[] = [];
  const transport = custom({
    async request(request: { method: string; params?: unknown }) {
      requests.push(request);
      if (request.method === "eth_chainId") return numberToHex(chainId);
      if (request.method === "eth_sendRawTransaction") return `0x${"ab".repeat(32)}`;
      if (request.method === "eth_blockNumber") return "0x10";
      throw new Error(`Unexpected ${request.method}`);
    },
  });
  const sent = () => {
    const raw = requests.find(({ method }) => method === "eth_sendRawTransaction");
    const [transaction]: Hex[] = Array.isArray(raw?.params) ? raw.params : [];
    if (!transaction) throw new Error("Nothing was sent.");
    return transaction;
  };
  return { transport, requests, sent };
}

function local() {
  const { transport, ...rest } = node(mainnet.id);
  const client = createClient({ account, chain: mainnet, transport });
  return { provider: viemClientToEip1193(client), ...rest };
}
const ask = (provider: EIP1193Provider, method: string, params?: unknown): Promise<unknown> =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- viem types requests per method.
  provider.request({ method, params } as never);

describe("an account that signs locally", () => {
  test("answers for its account and chain without asking the node", async () => {
    const { provider, requests } = local();
    expect(await ask(provider, "eth_accounts")).toEqual([account.address]);
    expect(await ask(provider, "eth_requestAccounts")).toEqual([account.address]);
    expect(await ask(provider, "eth_chainId")).toBe("0x1");
    expect(requests).toEqual([]);
  });

  test("signs messages and typed data as an app asks a wallet to", async () => {
    const wallet = createWalletClient({
      account: account.address,
      chain: mainnet,
      transport: custom(local().provider),
    });
    const signature = await wallet.signMessage({ message: "gm" });
    expect(await verifyMessage({ address: account.address, message: "gm", signature })).toBe(true);

    const typedData = {
      domain: { name: "Farm", chainId: 1 },
      types: { Harvest: [{ name: "amount", type: "uint256" }] },
      primaryType: "Harvest",
      message: { amount: 2n ** 200n },
    } as const;
    const signed = await wallet.signTypedData(typedData);
    expect(
      await verifyTypedData({ address: account.address, ...typedData, signature: signed }),
    ).toBe(true);
  });

  test("signs and sends a transaction with every value the app chose", async () => {
    const { provider, sent } = local();
    await ask(provider, "eth_sendTransaction", [
      {
        from: account.address,
        to: BOB,
        value: "0xde0b6b3a7640000",
        data: "0x1234",
        gas: "0x5208",
        nonce: "0x0",
        maxFeePerGas: "0x3b9aca00",
        maxPriorityFeePerGas: "0x1",
      },
    ]);
    expect(parseTransaction(sent())).toMatchObject({
      chainId: 1,
      to: BOB.toLowerCase(),
      value: 10n ** 18n,
      data: "0x1234",
      gas: 21_000n,
      maxFeePerGas: 10n ** 9n,
      maxPriorityFeePerGas: 1n,
    });
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the `2` of an EIP-1559 transaction, as parsed above.
    const serializedTransaction = sent() as `0x02${string}`;
    expect(await recoverTransactionAddress({ serializedTransaction })).toBe(account.address);
  });

  test("keeps the delegations of an EIP-7702 transaction", async () => {
    const { provider, sent } = local();
    const { r, s, yParity } = await account.signAuthorization({
      address: BOB,
      chainId: 1,
      nonce: 7,
    });
    await ask(provider, "eth_sendTransaction", [
      {
        to: account.address,
        gas: "0x186a0",
        nonce: "0x6",
        maxFeePerGas: "0x3b9aca00",
        maxPriorityFeePerGas: "0x1",
        authorizationList: [
          { address: BOB, chainId: "0x1", nonce: "0x7", r, s, yParity: numberToHex(yParity ?? 0) },
        ],
      },
    ]);
    expect(parseTransaction(sent())).toMatchObject({
      type: "eip7702",
      authorizationList: [{ address: BOB.toLowerCase(), chainId: 1, nonce: 7 }],
    });
  });

  test("passes reads to the node, and refuses what only a wallet can do", async () => {
    const { provider, requests } = local();
    expect(await ask(provider, "eth_blockNumber")).toBe("0x10");
    await expect(ask(provider, "wallet_sendCalls", [{}])).rejects.toMatchObject({ code: 4200 });
    expect(requests.map(({ method }) => method)).toEqual(["eth_blockNumber"]);
  });

  test("has one chain unless the vendor offers more", async () => {
    const { provider } = local();
    await ask(provider, "wallet_switchEthereumChain", [{ chainId: "0x1" }]);
    await expect(
      ask(provider, "wallet_switchEthereumChain", [{ chainId: "0x2105" }]),
    ).rejects.toMatchObject({ code: 4902 });
  });
});

const on = (chain: typeof mainnet | typeof base) =>
  createClient({ account, chain, transport: node(chain.id).transport });

function multichain() {
  const onSwitchChain = vi.fn(async (chainId: number) => on(chainId === base.id ? base : mainnet));
  const provider = viemClientToEip1193(on(mainnet), { onSwitchChain });
  const seen = vi.fn();
  provider.on("chainChanged", seen);
  const switchTo = (chainId: number) =>
    ask(provider, "wallet_switchEthereumChain", [{ chainId: numberToHex(chainId) }]);
  return { provider, onSwitchChain, seen, switchTo };
}

describe("switching chain", () => {
  test("moves to the vendor's client for that chain and says so", async () => {
    const { provider, onSwitchChain, seen, switchTo } = multichain();
    expect(await switchTo(base.id)).toBeNull();
    expect(onSwitchChain).toHaveBeenCalledExactlyOnceWith(base.id);
    expect(await ask(provider, "eth_chainId")).toBe("0x2105");
    expect(seen).toHaveBeenCalledExactlyOnceWith("0x2105");
  });

  test("stays where it is when the vendor refuses, and stops reporting when asked to", async () => {
    const { provider, onSwitchChain, seen, switchTo } = multichain();
    onSwitchChain.mockRejectedValueOnce(new Error("Unsupported."));
    await expect(switchTo(base.id)).rejects.toThrow("Unsupported.");
    expect(await ask(provider, "eth_chainId")).toBe("0x1");
    provider.removeListener("chainChanged", seen);
    await switchTo(base.id);
    expect(seen).not.toHaveBeenCalled();
  });
});

test("passes everything on when the vendor's transport is what signs", async () => {
  const request = vi.fn(async ({ method }: { method: string }) => `answer to ${method}`);
  const provider = viemClientToEip1193(
    createClient({ account: account.address, chain: mainnet, transport: custom({ request }) }),
  );
  const methods = ["eth_accounts", "personal_sign", "wallet_sendCalls", "eth_chainId"];
  for (const method of methods) expect(await ask(provider, method)).toBe(`answer to ${method}`);
  expect(request).toHaveBeenCalledTimes(methods.length);
});

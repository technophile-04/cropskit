import {
  type ExecutionPermissionRequest,
  requestExecutionPermissions,
} from "@cropskit/core/experimental/erc7715";
import { getWalletAssets } from "@cropskit/core/experimental/erc7811";
import { walletConnectWithCapabilities } from "@cropskit/core/experimental/erc7846";
import { mockWallet } from "@cropskit/testing";
import { connect, createConfig, http } from "@wagmi/core";
import { base, mainnet } from "viem/chains";
import { describe, expect, test, vi } from "vite-plus/test";

const ALICE = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const BOB = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const refuseWith = (code: number) => () => {
  throw Object.assign(new Error("From the wallet."), { code });
};

/** An app with one wallet that knows one more method. */
function app(method?: string, answer: (params: readonly unknown[]) => unknown = () => null) {
  const asked = vi.fn(answer);
  const config = createConfig({
    chains: [mainnet, base],
    transports: { [mainnet.id]: http(), [base.id]: http() },
    connectors: [mockWallet(method === undefined ? {} : { answers: { [method]: asked } })],
    storage: null,
  });
  const [connector] = config.connectors;
  if (!connector) throw new Error("There is one wallet.");
  return { config, connector, asked };
}
async function connected(...wallet: Parameters<typeof app>) {
  const opened = app(...wallet);
  await connect(opened.config, { connector: opened.connector });
  return opened;
}

describe("requestExecutionPermissions (ERC-7715)", () => {
  const METHOD = "wallet_requestExecutionPermissions";
  const permission: ExecutionPermissionRequest = {
    chainId: base.id,
    to: BOB,
    permission: {
      type: "native-token-allowance",
      isAdjustmentAllowed: true,
      data: { allowance: "0x1DCD6500" },
    },
    rules: [{ type: "expiry", data: { timestamp: 1_577_840_461 } }],
  };
  const grant = { context: "0x5e55", dependencies: [], delegationManager: BOB };

  test("asks in the wire format, and returns what was granted rather than requested", async () => {
    const less = { ...permission.permission, data: { allowance: "0x1" } };
    const { config, asked } = await connected(METHOD, ([request]) => [
      { ...Object(request), from: ALICE, permission: less, ...grant },
    ]);
    expect(await requestExecutionPermissions(config, { permissions: [permission] })).toEqual([
      { ...permission, from: ALICE, permission: less, ...grant },
    ]);
    expect(asked).toHaveBeenCalledExactlyOnceWith([{ ...permission, chainId: "0x2105" }]);
  });

  test.each([
    ["does not know the method", undefined, "E_METHOD_UNSUPPORTED"],
    ["was declined by the user", refuseWith(4001), "E_USER_REJECTED"],
  ])("rejects when the wallet %s", async (_, answer, code) => {
    const { config } = await connected(answer && METHOD, answer);
    await expect(
      requestExecutionPermissions(config, { permissions: [permission] }),
    ).rejects.toMatchObject({ name: "CropsKitError", code });
  });
});

describe("getWalletAssets (ERC-7811)", () => {
  const METHOD = "wallet_getAssets";
  const metadata = { name: "USD Coin", symbol: "USDC", decimals: 6 };
  const native = { address: "native", balance: "0xde0b6b3a7640000", type: "native" };
  const usdc = { address: USDC, balance: "0xf4240", type: "ERC20", metadata };

  test("asks about the wallet's own chain, unless told otherwise", async () => {
    const { config, asked } = await connected(METHOD, () => ({ "0x1": [native, usdc] }));
    expect(await getWalletAssets(config)).toEqual([
      { chainId: 1, type: "native", address: "native", balance: 10n ** 18n },
      { chainId: 1, type: "erc20", address: USDC, balance: 1_000_000n, metadata },
    ]);
    expect(asked).toHaveBeenLastCalledWith([{ account: ALICE, chainFilter: ["0x1"] }]);

    await getWalletAssets(config, { chainIds: [1, base.id], types: ["erc20"] });
    expect(asked).toHaveBeenLastCalledWith([
      { account: ALICE, chainFilter: ["0x1", "0x2105"], assetTypeFilter: ["erc20"] },
    ]);
  });

  test("asks about exactly the assets it is given", async () => {
    const { config, asked } = await connected(METHOD, () => ({ "0x2105": [native] }));
    const assets = [
      { chainId: 1, address: USDC, type: "erc20" },
      { chainId: base.id, address: "native", type: "native" },
      { chainId: 1, address: "native", type: "native" },
    ] as const;
    expect(await getWalletAssets(config, { assets })).toMatchObject([{ chainId: base.id }]);
    expect(asked).toHaveBeenCalledWith([
      {
        account: ALICE,
        assetFilter: {
          "0x1": [
            { address: USDC, type: "erc20" },
            { address: "native", type: "native" },
          ],
          "0x2105": [{ address: "native", type: "native" }],
        },
      },
    ]);
  });

  test("drops chains that nobody asked about, and the total some wallets add", async () => {
    const { config } = await connected(METHOD, () => ({
      "0x0": [native],
      "0x01": [native],
      "0xa": [native],
    }));
    expect(await getWalletAssets(config)).toMatchObject([{ chainId: 1, type: "native" }]);
  });

  test("never claims metadata that the wallet left out", async () => {
    const broken = { ...usdc, metadata: { name: "USD Coin" } };
    const vault = { address: USDC, balance: "0x1", type: "erc4626", metadata: { apy: 4 } };
    const { config } = await connected(METHOD, () => ({ "0x1": [broken, vault] }));
    expect(await getWalletAssets(config)).toMatchObject([
      { type: "other", reportedType: "ERC20", metadata: { name: "USD Coin" } },
      { type: "other", reportedType: "erc4626", metadata: { apy: 4 } },
    ]);
  });

  test("rejects when the wallet does not know the method, or never answers", async () => {
    const { config } = await connected();
    await expect(getWalletAssets(config)).rejects.toMatchObject({ code: "E_METHOD_UNSUPPORTED" });

    const hung = await connected(METHOD, () => new Promise(() => {}));
    vi.useFakeTimers();
    try {
      const answer = expect(getWalletAssets(hung.config)).rejects.toMatchObject({
        code: "E_CONNECT_TIMEOUT",
      });
      await vi.advanceTimersByTimeAsync(15_000);
      await answer;
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("walletConnectWithCapabilities (ERC-7846)", () => {
  const METHOD = "wallet_connect";
  const capabilities = { signInWithEthereum: { nonce: "12345678", chainId: "0x1" } };

  test("connects and returns what the wallet granted", async () => {
    const signed = { signInWithEthereum: { message: "app.example wants…", signature: "0x12" } };
    const { connector, asked } = app(METHOD, () => ({
      accounts: [{ address: ALICE.toLowerCase(), capabilities: signed }, { address: BOB }],
    }));
    expect(await walletConnectWithCapabilities(connector, capabilities)).toEqual({
      status: "connected",
      accounts: [
        { address: ALICE, capabilities: signed },
        { address: BOB, capabilities: {} },
      ],
    });
    expect(asked).toHaveBeenCalledExactlyOnceWith([{ version: "1", capabilities }]);
  });

  test.each([undefined, refuseWith(4200), refuseWith(-32601)])(
    "says so when the wallet does not know the method",
    async (answer) => {
      const { connector } = app(answer && METHOD, answer);
      expect(await walletConnectWithCapabilities(connector, capabilities)).toEqual({
        status: "unsupported",
      });
    },
  );

  test("does not mistake a user who declined for a wallet that cannot", async () => {
    const { connector } = app(METHOD, refuseWith(4001));
    await expect(walletConnectWithCapabilities(connector, capabilities)).rejects.toMatchObject({
      code: "E_USER_REJECTED",
    });
  });
});

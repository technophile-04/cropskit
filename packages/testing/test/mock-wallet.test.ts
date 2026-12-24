import { connect, createConfig, disconnect, getConnection, switchChain } from "@wagmi/core";
import { mockWallet } from "@cropskit/testing";
import { http } from "viem";
import { mainnet, sepolia } from "viem/chains";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

const ALICE = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const BOB = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";

const appWith = (...connectors: ReturnType<typeof mockWallet>[]) =>
  createConfig({
    chains: [mainnet, sepolia],
    transports: { [mainnet.id]: http(), [sepolia.id]: http() },
    connectors,
    storage: null,
  });

const connectTo = (config: ReturnType<typeof appWith>) => {
  const [connector] = config.connectors;
  if (!connector) throw new Error("The app has no connector");
  return connect(config, { connector });
};

const discoverable = () =>
  mockWallet({ name: "Announced", rdns: "org.example.announced", accounts: [ALICE] });

describe("a mock wallet used as a wagmi connector", () => {
  test("connects with its scripted account and chain after one prompt", async () => {
    const wallet = mockWallet({ accounts: [ALICE], chainId: sepolia.id });
    const config = appWith(wallet);

    await connectTo(config);

    expect(getConnection(config)).toMatchObject({ address: ALICE, chainId: 11155111 });
    expect(wallet.promptCount()).toBe(1);
  });

  test("forgets the site when wagmi disconnects", async () => {
    const wallet = mockWallet({ isAuthorized: true });
    const config = appWith(wallet);
    await connectTo(config);

    await disconnect(config);

    expect(getConnection(config).status).toBe("disconnected");
    await expect(config.connectors[0]?.isAuthorized()).resolves.toBe(false);
  });

  test("rejects with the scripted error", async () => {
    const outage = new Error("The wallet crashed.");
    const config = appWith(mockWallet({ failOnConnect: outage }));

    await expect(connectTo(config)).rejects.toBe(outage);
    expect(getConnection(config).status).toBe("disconnected");
  });

  test("refuses a second prompt while one is open, like real extensions do", async () => {
    const config = appWith(mockWallet({ connectDelayMs: Infinity }));
    void connectTo(config);

    await expect(connectTo(config)).rejects.toMatchObject({ code: -32002 });
  });

  test("passes account and chain changes on to wagmi", async () => {
    const wallet = mockWallet({ accounts: [ALICE] });
    const config = appWith(wallet);
    await connectTo(config);

    wallet.emitAccountsChanged([BOB]);
    wallet.emitChainChanged(sepolia.id);

    expect(getConnection(config)).toMatchObject({ address: BOB, chainId: 11155111 });
  });

  test("stays on its chain when the user declines to switch", async () => {
    const declined = Object.assign(new Error("Declined"), { code: 4001 });
    const asked: number[] = [];
    const config = appWith(
      mockWallet({
        onSwitchChain: async (chainId) => {
          asked.push(chainId);
          if (asked.length === 1) throw declined;
        },
      }),
    );
    await connectTo(config);

    await expect(switchChain(config, { chainId: sepolia.id })).rejects.toMatchObject({
      code: 4001,
    });
    expect(getConnection(config).chainId).toBe(mainnet.id);
    await switchChain(config, { chainId: sepolia.id });
    expect(getConnection(config).chainId).toBe(sepolia.id);
    expect(asked).toEqual([sepolia.id, sepolia.id]);
  });

  test("switches chain when wagmi asks", async () => {
    const config = appWith(mockWallet());
    await connectTo(config);

    await switchChain(config, { chainId: sepolia.id });

    expect(getConnection(config).chainId).toBe(11155111);
  });

  test.each([
    ["revokes the site", (wallet: ReturnType<typeof mockWallet>) => wallet.emitAccountsChanged([])],
    ["disconnects", (wallet: ReturnType<typeof mockWallet>) => wallet.emitDisconnect()],
  ])("disconnects wagmi when the wallet %s", async (_, act) => {
    const wallet = mockWallet();
    const config = appWith(wallet);
    await connectTo(config);

    act(wallet);

    expect(getConnection(config).status).toBe("disconnected");
  });
});

describe("a mock wallet's EIP-1193 provider", () => {
  test("keeps accounts private until the site is authorized", async () => {
    const { provider } = mockWallet({ accounts: [ALICE] });

    await expect(provider.request({ method: "eth_accounts" })).resolves.toEqual([]);
    await provider.request({ method: "eth_requestAccounts" });
    await expect(provider.request({ method: "eth_accounts" })).resolves.toEqual([ALICE]);
  });

  test("answers wallet_getCapabilities for the requested chains plus all-chain 0x0", async () => {
    const { provider } = mockWallet({
      accounts: [ALICE],
      isAuthorized: true,
      eip5792Capabilities: {
        "0x0": { atomic: { status: "supported" } },
        "0x1": { paymasterService: { supported: true } },
        "0xaa36a7": { paymasterService: { supported: false } },
      },
    });

    await expect(
      provider.request({ method: "wallet_getCapabilities", params: [ALICE, ["0x1"]] }),
    ).resolves.toEqual({
      "0x0": { atomic: { status: "supported" } },
      "0x1": { paymasterService: { supported: true } },
    });
  });

  test("reports methods it does not script as unsupported", async () => {
    const { provider } = mockWallet({ isAuthorized: true });

    await expect(
      provider.request({ method: "wallet_getCapabilities", params: [ALICE] }),
    ).rejects.toMatchObject({ code: 4200 });
  });
});

describe("a mock wallet announced over EIP-6963", () => {
  beforeEach(() => void vi.stubGlobal("window", new EventTarget()));
  afterEach(() => void vi.unstubAllGlobals());

  test("is discovered by an app that loads later, and connects", async () => {
    discoverable().announce();

    const config = appWith();
    expect(config.connectors.map(({ id }) => id)).toEqual(["org.example.announced"]);

    await connectTo(config);
    expect(getConnection(config).address).toBe(ALICE);
  });

  test("is discovered by an app that is already running", () => {
    const config = appWith();
    discoverable().announce();
    expect(config.connectors.map(({ name }) => name)).toEqual(["Announced"]);
  });
});

describe("answers", () => {
  test("let a test script methods the wallet leaves out, or replace its own", async () => {
    const wallet = mockWallet({
      answers: {
        personal_sign: ([message]) => `signed ${message}`,
        eth_chainId: () => "0xa",
        wallet_sendCalls: () => {
          throw Object.assign(new Error("No."), { code: 5760 });
        },
      },
    });
    const request = (method: string, params?: unknown[]) =>
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- viem types requests per method.
      wallet.provider.request({ method, params } as never);
    expect(await request("personal_sign", ["0x68"])).toBe("signed 0x68");
    expect(await request("eth_chainId")).toBe("0xa");
    await expect(request("wallet_sendCalls")).rejects.toMatchObject({ code: 5760 });
    await expect(request("eth_sign")).rejects.toMatchObject({ code: 4200 });
  });
});

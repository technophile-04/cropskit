import {
  getAtomicStatus,
  getMergedCapabilities,
  hasPaymasterService,
} from "@cropskit/core/capabilities";
import { eip5792Wallet, mockWallet, type MockWallet } from "@cropskit/testing";
import { connect, createConfig, http } from "@wagmi/core";
import { base, mainnet } from "viem/chains";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";

afterEach(() => void vi.useRealTimers());

async function connected(...wallets: [MockWallet, ...MockWallet[]]) {
  const config = createConfig({
    chains: [mainnet, base],
    transports: { [mainnet.id]: http(), [base.id]: http() },
    connectors: wallets,
    storage: null,
  });
  for (const connector of config.connectors) await connect(config, { connector });
  return config;
}

describe("getMergedCapabilities", () => {
  test("adds what the wallet supports on every chain to what it supports on this one", async () => {
    const config = await connected(eip5792Wallet());
    expect(await getMergedCapabilities(config, { chainId: 1 })).toEqual({
      atomic: { status: "supported" },
      paymasterService: { supported: true },
    });
    expect(await getMergedCapabilities(config, { chainId: 8453 })).toEqual({
      atomic: { status: "supported" },
    });
  });

  test("defaults to the chain and account the wallet is on", async () => {
    const config = await connected(eip5792Wallet({ chainId: 8453 }));
    expect(await getMergedCapabilities(config)).toEqual({ atomic: { status: "supported" } });
  });

  test("lets a chain overrule what holds for every chain", async () => {
    const config = await connected(
      eip5792Wallet({
        eip5792Capabilities: {
          "0x0": { atomic: { status: "supported" }, paymasterService: { supported: true } },
          "0x2105": { atomic: { status: "unsupported" } },
        },
      }),
    );
    expect(await getMergedCapabilities(config, { chainId: 8453 })).toEqual({
      atomic: { status: "unsupported" },
      paymasterService: { supported: true },
    });
  });

  test("hears about every chain from a wallet that answers for the asked chains alone", async () => {
    const everything = { "0x0": { atomic: { status: "supported" } }, "0x1": {} };
    const config = await connected(
      mockWallet({
        answers: {
          wallet_getCapabilities: ([, chains]) => (chains ? { "0x1": {} } : everything),
        },
      }),
    );
    expect(await getMergedCapabilities(config, { chainId: 1 })).toEqual({
      atomic: { status: "supported" },
    });
  });

  test("passes capabilities on that nobody has heard of yet, by the name the wallet gave", async () => {
    const future = { frameTransactions: { supported: true, modes: [1, 2] } };
    const addSubAccount = { supported: true, keyTypes: ["address"] };
    const config = await connected(
      eip5792Wallet({ eip5792Capabilities: { "0x0": future, "0x01": { addSubAccount } } }),
    );
    expect(await getMergedCapabilities(config, { chainId: 1 })).toEqual({
      ...future,
      addSubAccount,
    });
  });

  test("is empty for a wallet without EIP-5792", async () => {
    expect(await getMergedCapabilities(await connected(mockWallet()))).toEqual({});
  });

  test("asks the given wallet, whichever is current", async () => {
    const config = await connected(eip5792Wallet(), mockWallet());
    const [connector] = config.connectors;
    expect(await getMergedCapabilities(config)).toEqual({});
    expect(await getMergedCapabilities(config, { connector })).toMatchObject({
      atomic: { status: "supported" },
    });
  });

  test("gives up on a wallet that never answers", async () => {
    const config = await connected(
      mockWallet({ answers: { wallet_getCapabilities: () => new Promise(() => {}) } }),
    );
    vi.useFakeTimers();
    const answer = expect(getMergedCapabilities(config)).rejects.toMatchObject({
      code: "E_CONNECT_TIMEOUT",
    });
    await vi.advanceTimersByTimeAsync(10_000);
    await answer;
  });

  test("rejects with a CropsKitError when the wallet refuses, or there is none", async () => {
    const refusing = await connected(
      mockWallet({
        answers: {
          wallet_getCapabilities: () => {
            throw Object.assign(new Error("Not now."), { code: 4001 });
          },
        },
      }),
    );
    await expect(getMergedCapabilities(refusing)).rejects.toMatchObject({
      name: "CropsKitError",
      code: "E_USER_REJECTED",
    });
    const nobody = createConfig({ chains: [mainnet], transports: { [mainnet.id]: http() } });
    await expect(getMergedCapabilities(nobody)).rejects.toMatchObject({
      code: "E_SESSION_EXPIRED",
    });
  });
});

describe("reading capabilities", () => {
  test.each([
    [{ atomic: { status: "supported" } }, "supported"],
    [{ atomic: { status: "ready" } }, "ready"],
    [{ atomic: { status: "unsupported" } }, "unsupported"],
    // EIP-5792: a chain without the capability does not support batching.
    [{}, "unsupported"],
    [{ atomic: { status: "someday" } }, "unsupported"],
    [{ atomic: true }, "unsupported"],
  ])("the atomic status of %j is %s", (capabilities, status) => {
    expect(getAtomicStatus(capabilities)).toBe(status);
  });

  test.each([
    [{ paymasterService: { supported: true } }, true],
    [{ paymasterService: { supported: false } }, false],
    [{}, false],
  ])("whether %j can use a paymaster is %s", (capabilities, expected) => {
    expect(hasPaymasterService(capabilities)).toBe(expected);
  });
});

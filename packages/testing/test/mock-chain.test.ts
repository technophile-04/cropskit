import { mockChain, type MockChainOptions, type MockEnsEntry } from "@cropskit/testing";
import { type Chain, createPublicClient, erc20Abi, toCoinType } from "viem";
import { base, mainnet } from "viem/chains";
import { describe, expect, test, vi } from "vite-plus/test";

const ALICE = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const BOB = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const AVATAR = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=";
const ALICE_ENTRY: MockEnsEntry = {
  address: ALICE,
  name: "alice.eth",
  aliases: ["al.eth"],
  avatar: AVATAR,
};

/** What an app reads through: viem encodes each question and decodes each answer. */
const appOn = (options?: MockChainOptions, chain: Chain = mainnet) =>
  createPublicClient({ chain, transport: mockChain(options) });
/** The same, asking several things at once, as `wagmi` does by default. */
const batchingAppOn = (options?: MockChainOptions) =>
  createPublicClient({
    batch: { multicall: true },
    chain: mainnet,
    transport: mockChain(options),
  });

describe("the chain itself", () => {
  test("is mainnet with empty accounts by default", async () => {
    const app = appOn();
    await expect(app.getChainId()).resolves.toBe(1);
    await expect(app.getBalance({ address: ALICE })).resolves.toBe(0n);
  });

  test("has the id of the client's chain, unless the test gives it another", async () => {
    await expect(appOn({}, base).getChainId()).resolves.toBe(8453);
    await expect(appOn({ chainId: 5 }, base).getChainId()).resolves.toBe(5);
  });

  test("has the id and the balance that the test gives it", async () => {
    const app = appOn({ chainId: 8453, balance: 1_500_000_000_000_000_000n });
    await expect(app.getChainId()).resolves.toBe(8453);
    await expect(app.getBalance({ address: BOB })).resolves.toBe(1_500_000_000_000_000_000n);
  });
});

describe("ENS names", () => {
  test("lead from an address to its primary name", async () => {
    const app = appOn({ ens: [ALICE_ENTRY] });
    await expect(app.getEnsName({ address: ALICE })).resolves.toBe("alice.eth");
    await expect(app.getEnsName({ address: BOB })).resolves.toBeNull();
  });

  test("work both ways for addresses in capitals", async () => {
    const app = appOn({
      ens: [
        { ...ALICE_ENTRY, address: "0xF39FD6E51AAD88F6F4CE6AB8827279CFFFB92266" },
        {
          address: BOB,
          name: "bob.eth",
          aliases: ["robert.eth"],
          owner: "0xF39FD6E51AAD88F6F4CE6AB8827279CFFFB92266",
        },
      ],
    });
    await expect(app.getEnsName({ address: ALICE })).resolves.toBe("alice.eth");
    for (const name of ["alice.eth", "al.eth", "bob.eth", "robert.eth"])
      await expect(app.getEnsAddress({ name }), name).resolves.toBe(ALICE);
  });

  test("need a real address, and say so before anyone asks", () => {
    expect(() => mockChain({ ens: [{ address: "0x1234", name: "alice.eth" }] })).toThrow(
      /Address "0x1234" is invalid/,
    );
  });

  test("lead back to the address, by the primary name and by each alias", async () => {
    const app = appOn({ ens: [ALICE_ENTRY, { address: BOB, name: "Bob.eth" }] });
    await expect(app.getEnsAddress({ name: "alice.eth" })).resolves.toBe(ALICE);
    await expect(app.getEnsAddress({ name: "al.eth" })).resolves.toBe(ALICE);
    await expect(app.getEnsAddress({ name: "bob.eth" })).resolves.toBe(BOB);
  });

  test.each(["nobody.eth", "sub.alice.eth", "alice.eth.eth", "lice.eth"])(
    "say that %s belongs to nobody",
    async (name) => {
      const app = appOn({ ens: [ALICE_ENTRY] });
      await expect(app.getEnsAddress({ name })).resolves.toBeNull();
      await expect(app.getEnsAvatar({ name })).resolves.toBeNull();
    },
  );

  test("can be claimed by an address that they do not lead back to", async () => {
    const app = appOn({ ens: [{ address: ALICE, name: "vitalik.eth", owner: BOB }] });
    await expect(app.getEnsName({ address: ALICE })).resolves.toBe("vitalik.eth");
    await expect(app.getEnsAddress({ name: "vitalik.eth" })).resolves.toBe(BOB);
  });

  test("have an avatar, and no other text record", async () => {
    const app = appOn({ ens: [ALICE_ENTRY, { address: BOB, name: "bob.eth" }] });
    await expect(app.getEnsAvatar({ name: "alice.eth" })).resolves.toBe(AVATAR);
    await expect(app.getEnsAvatar({ name: "al.eth" })).resolves.toBe(AVATAR);
    await expect(app.getEnsAvatar({ name: "bob.eth" })).resolves.toBeNull();
    await expect(app.getEnsText({ name: "alice.eth", key: "url" })).resolves.toBeNull();
  });

  test("are for Ethereum, by its coin type too, and for no other chain", async () => {
    const app = appOn({ ens: [ALICE_ENTRY] });
    const ethereum = 60n;
    // `viem` leaves out the checksum when it is asked for a coin type.
    await expect(app.getEnsAddress({ name: "alice.eth", coinType: ethereum })).resolves.toBe(
      ALICE.toLowerCase(),
    );
    await expect(app.getEnsAddress({ name: "no.eth", coinType: ethereum })).resolves.toBeNull();
    await expect(app.getEnsName({ address: ALICE, coinType: ethereum })).resolves.toBe("alice.eth");
    const coinType = toCoinType(base.id);
    await expect(app.getEnsAddress({ name: "alice.eth", coinType })).resolves.toBeNull();
    await expect(app.getEnsName({ address: ALICE, coinType })).resolves.toBeNull();
  });

  test("come from ENS's own contract alone", async () => {
    const app = appOn({ ens: [ALICE_ENTRY] });
    const asked = app.getEnsName({ address: ALICE, universalResolverAddress: BOB, strict: true });
    await expect(asked).rejects.toThrow(/answers no contract but/);
  });
});

describe("several questions at once", () => {
  test("get the answers that each would get alone", async () => {
    const app = batchingAppOn({ balance: 7n, ens: [ALICE_ENTRY] });
    await expect(
      Promise.all([
        app.getBalance({ address: ALICE }),
        app.getEnsName({ address: ALICE }),
        app.getEnsAddress({ name: "al.eth" }),
        app.getEnsAvatar({ name: "nobody.eth" }),
      ]),
    ).resolves.toEqual([7n, "alice.eth", ALICE, null]);
  });

  test("fail one by one, each with its reason", async () => {
    const app = batchingAppOn({ ens: [ALICE_ENTRY] });
    const [name, supply] = await Promise.allSettled([
      app.getEnsName({ address: ALICE }),
      app.readContract({ address: BOB, abi: erc20Abi, functionName: "totalSupply" }),
    ]);
    expect(name).toMatchObject({ value: "alice.eth" });
    expect(supply).toMatchObject({
      reason: { message: expect.stringMatching(/answers no contract but.*`answers`/s) },
    });
  });

  test("ask `answers` for the balance too", async () => {
    const asked = vi.fn((_params: readonly unknown[]) => "0x9");
    const app = batchingAppOn({ balance: 1n, answers: { eth_getBalance: asked } });
    await expect(app.getBalance({ address: ALICE })).resolves.toBe(9n);
    expect(asked).toHaveBeenCalledExactlyOnceWith([ALICE, "latest"]);
  });

  test("fail together if one of them must not fail", async () => {
    const app = appOn();
    const calls = app.multicall({
      allowFailure: false,
      contracts: [{ address: BOB, abi: erc20Abi, functionName: "totalSupply" }],
    });
    await expect(calls).rejects.toThrow(/answers no contract but/);
  });
});

describe("answers by method name", () => {
  test("get the params, and win over what the chain does by itself", async () => {
    const asked = vi.fn((_params: readonly unknown[]) => "0x7");
    const app = appOn({ balance: 1n, answers: { eth_getBalance: asked } });
    await expect(app.getBalance({ address: ALICE })).resolves.toBe(7n);
    expect(asked).toHaveBeenCalledExactlyOnceWith([ALICE, "latest"]);
  });

  test("teach the chain other methods, and may take their time", async () => {
    const app = appOn({ answers: { eth_blockNumber: async () => "0x10" } });
    await expect(app.getBlockNumber({ cacheTime: 0 })).resolves.toBe(16n);
  });

  test("can fail, which the app hears at once", async () => {
    const down = vi.fn(() => Promise.reject(new Error("The node is down.")));
    const app = appOn({ answers: { eth_getBalance: down } });
    await expect(app.getBalance({ address: ALICE })).rejects.toThrow("The node is down.");
    expect(down).toHaveBeenCalledOnce();
  });

  test("are what an unknown request asks for", async () => {
    const app = appOn();
    await expect(app.getGasPrice()).rejects.toThrow(/does not support eth_gasPrice.*`answers`/s);
    const call = app.call({ to: BOB, data: "0x70a08231" });
    await expect(call).rejects.toThrow(/answers no contract but.*`eth_call`.*`answers`/s);
  });
});

test("answers ENS and balances without a request, as long as the avatar is a data URI", async () => {
  const fetched = vi.spyOn(globalThis, "fetch");
  const app = appOn({ ens: [ALICE_ENTRY] });
  await app.getEnsAvatar({ name: "alice.eth" });
  await app.getBalance({ address: ALICE });
  expect(fetched).not.toHaveBeenCalled();
  fetched.mockRestore();
});

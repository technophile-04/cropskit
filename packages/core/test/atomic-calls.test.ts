import { sendAtomicCalls } from "@cropskit/core/capabilities";
import { mockWallet, type MockWalletOptions } from "@cropskit/testing";
import { connect, createConfig, http } from "@wagmi/core";
import { parseAbi, parseEther } from "viem";
import { base, mainnet } from "viem/chains";
import { describe, expect, test, vi } from "vite-plus/test";

const BOB = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const calls = [{ to: BOB, value: parseEther("1") }, { to: BOB }] as const;
const walletError = (code: number) => Object.assign(new Error("From the wallet."), { code });

/** A connected wallet whose answers to `wallet_sendCalls` and other batch methods a test scripts. */
async function wallet(
  status: string | undefined,
  { answers, ...options }: MockWalletOptions & { send?: () => unknown } = {},
) {
  const send = vi.fn(options.send ?? (() => ({ id: "0xba7c4" })));
  const other = vi.fn();
  const connector = mockWallet({
    ...options,
    ...(status && { eip5792Capabilities: { "0x0": { atomic: { status } } } }),
    answers: {
      wallet_sendCalls: ([request]) => Reflect.apply(send, undefined, [request]),
      eth_sendTransaction: other,
      ...answers,
    },
  });
  const config = createConfig({
    chains: [mainnet, base],
    transports: { [mainnet.id]: http(), [base.id]: http() },
    connectors: [connector],
    storage: null,
  });
  const [connection] = config.connectors;
  if (connection) await connect(config, { connector: connection });
  return { config, send, other };
}

describe("sendAtomicCalls", () => {
  test.each(["supported", "ready"])(
    "requires atomicity from a wallet whose status is %s",
    async (status) => {
      const { config, send } = await wallet(status);
      expect(await sendAtomicCalls(config, { calls })).toEqual({ id: "0xba7c4" });
      expect(send).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          atomicRequired: true,
          chainId: "0x1",
          calls: [
            expect.objectContaining({ to: BOB, value: "0xde0b6b3a7640000" }),
            expect.objectContaining({ to: BOB }),
          ],
        }),
      );
    },
  );

  test("encodes contract calls, and sends to the asked chain along with a paymaster", async () => {
    const { config, send } = await wallet("supported");
    const paymasterService = { url: "https://app.example/api/paymaster" };
    await sendAtomicCalls(config, {
      chainId: base.id,
      calls: [{ to: BOB, abi: parseAbi(["function ping()"]), functionName: "ping" }],
      capabilities: { paymasterService },
    });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        chainId: "0x2105",
        // The selector of ping().
        calls: [expect.objectContaining({ data: "0x5c36b186" })],
        capabilities: { paymasterService },
      }),
    );
  });

  test.each([["unsupported"], [undefined]])(
    "asks nothing of a wallet whose status is %s, and never sends the calls one by one",
    async (status) => {
      const { config, send, other } = await wallet(status);
      await expect(sendAtomicCalls(config, { calls })).rejects.toMatchObject({
        name: "CropsKitError",
        code: "E_ATOMIC_UNSUPPORTED",
      });
      expect(send).not.toHaveBeenCalled();
      expect(other).not.toHaveBeenCalled();
    },
  );

  test("does not let options from untyped code turn the guarantee off", async () => {
    const { config, send } = await wallet("supported", {
      send: () => Promise.reject(walletError(-32601)),
    });
    const sloppy = { calls, forceAtomic: false, experimental_fallback: true };
    await expect(sendAtomicCalls(config, sloppy)).rejects.toMatchObject({
      code: "E_ATOMIC_UNSUPPORTED",
    });
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ atomicRequired: true }));
  });

  test.each([
    [5750, "E_UPGRADE_REJECTED"],
    [5760, "E_ATOMIC_UNSUPPORTED"],
    [4001, "E_USER_REJECTED"],
  ])("reports the wallet's %d as %s", async (code, expected) => {
    const { config, other } = await wallet("ready", {
      send: () => Promise.reject(walletError(code)),
    });
    await expect(sendAtomicCalls(config, { calls })).rejects.toMatchObject({ code: expected });
    expect(other).not.toHaveBeenCalled();
  });

  test("leaves it to the wallet when that will not say what it can do", async () => {
    const { config, send } = await wallet("supported", {
      answers: { wallet_getCapabilities: () => Promise.reject(walletError(4100)) },
    });
    expect(await sendAtomicCalls(config, { calls })).toEqual({ id: "0xba7c4" });
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ atomicRequired: true }));
  });

  test("rejects without a connected wallet", async () => {
    const config = createConfig({ chains: [mainnet], transports: { [mainnet.id]: http() } });
    await expect(sendAtomicCalls(config, { calls })).rejects.toMatchObject({
      code: "E_SESSION_EXPIRED",
    });
  });
});

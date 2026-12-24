// @vitest-environment jsdom
import { useAtomicCalls, useCapabilities, useDelegation } from "@cropskit/react/capabilities";
import { eip5792Wallet, mockWallet, type MockWallet } from "@cropskit/testing";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, onTestFinished, test, vi } from "vite-plus/test";
import { connect, disconnect, switchConnection } from "wagmi/actions";
import { mainnet, sepolia } from "wagmi/chains";
import { type App, browser, deferred, find, Providers } from "./app.tsx";

const ALICE = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const BOB = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const DELEGATE = "0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B";

const batching = (status: string) => ({ "0x1": { atomic: { status } } });

const inApp =
  (config: App) =>
  ({ children }: { children: ReactNode }) => <Providers config={config}>{children}</Providers>;

async function open<Result>(hook: () => Result, ...wallets: [MockWallet, ...MockWallet[]]) {
  const config = browser().load(wallets);
  const { result } = renderHook(hook, { wrapper: inApp(config) });
  const use = (id: string) => act(() => connect(config, { connector: find(config, id) }));
  return { config, result, use };
}

describe("useCapabilities", () => {
  test("says what the connected wallet can do on its chain", async () => {
    const { result, use } = await open(() => useCapabilities(), eip5792Wallet());
    await waitFor(() => expect(result.current).toEqual({ status: "disconnected" }));
    await use("eip-5792");
    await waitFor(() =>
      expect(result.current).toEqual({
        status: "ready",
        atomic: "supported",
        hasPaymaster: true,
        capabilities: { atomic: { status: "supported" }, paymasterService: { supported: true } },
      }),
    );
  });

  test("never shows what another account, chain or wallet could do", async () => {
    const one = mockWallet({
      id: "one",
      answers: {
        wallet_getCapabilities: ([account]) => batching(account === ALICE ? "supported" : "ready"),
      },
    });
    const { config, result, use } = await open(() => useCapabilities(), one, mockWallet());
    const seen = async (atomic: string) => {
      await waitFor(() => expect(result.current).toMatchObject({ status: "ready", atomic }));
    };
    await use("one");
    await seen("supported");

    act(() => one.emitAccountsChanged([BOB]));
    expect(result.current).toEqual({ status: "loading" });
    await seen("ready");

    act(() => one.emitChainChanged(sepolia.id));
    expect(result.current).toEqual({ status: "loading" });
    await seen("unsupported");

    act(() => one.emitChainChanged(mainnet.id));
    await seen("ready");
    await use("mock");
    await seen("unsupported");
    await act(() => switchConnection(config, { connector: find(config, "one") }));
    await seen("ready");
    await act(() => disconnect(config, { connector: find(config, "one") }));
    await seen("unsupported");
  });

  test("can ask about another chain than the one the wallet is on", async () => {
    const { result, use } = await open(
      () => useCapabilities({ chainId: sepolia.id }),
      eip5792Wallet(),
    );
    await use("eip-5792");
    await waitFor(() =>
      expect(result.current).toMatchObject({ status: "ready", hasPaymaster: false }),
    );
  });

  test("reports a wallet that will not say, after asking once", async () => {
    const refuse = vi.fn(() => Promise.reject(Object.assign(new Error("No."), { code: 4001 })));
    const { result, use } = await open(
      () => useCapabilities(),
      mockWallet({ answers: { wallet_getCapabilities: refuse } }),
    );
    await use("mock");
    await waitFor(() =>
      expect(result.current).toMatchObject({
        status: "failed",
        error: { code: "E_USER_REJECTED" },
      }),
    );
    expect(refuse).toHaveBeenCalledTimes(1);
  });
});

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe("useAtomicCalls", () => {
  const calls = [{ to: BOB }] as const;
  const atomic = { "0x0": { atomic: { status: "ready" } } };

  test("sends one batch for three quick clicks, and says how to follow it", async () => {
    const approval = deferred<{ id: string }>();
    const wallet_sendCalls = vi.fn(() => approval.promise);
    const { result, use } = await open(
      useAtomicCalls,
      mockWallet({ eip5792Capabilities: atomic, answers: { wallet_sendCalls } }),
    );
    await use("mock");
    expect(result.current.batch).toEqual({ status: "idle" });
    act(() => {
      for (let click = 0; click < 3; click += 1) result.current.send({ calls });
    });
    expect(result.current.batch).toEqual({ status: "pending" });
    approval.resolve({ id: "0xba7c4" });
    await waitFor(() => expect(result.current.batch).toEqual({ status: "sent", id: "0xba7c4" }));
    expect(wallet_sendCalls).toHaveBeenCalledTimes(1);
  });

  test("reports why it failed, and can be sent again", async () => {
    const wallet_sendCalls = vi
      .fn(() => Promise.resolve({ id: "0x2" }))
      .mockRejectedValueOnce(Object.assign(new Error("No upgrade."), { code: 5750 }));
    const { result, use } = await open(
      useAtomicCalls,
      mockWallet({ eip5792Capabilities: atomic, answers: { wallet_sendCalls } }),
    );
    await use("mock");
    act(() => result.current.send({ calls }));
    await waitFor(() =>
      expect(result.current.batch).toMatchObject({
        status: "failed",
        error: { code: "E_UPGRADE_REJECTED" },
      }),
    );
    act(() => result.current.send({ calls }));
    await waitFor(() => expect(result.current.batch).toEqual({ status: "sent", id: "0x2" }));
  });

  test("ignores the answer to a batch the user gave up on", async () => {
    const approval = deferred<{ id: string }>();
    const { result, use } = await open(
      useAtomicCalls,
      mockWallet({
        eip5792Capabilities: atomic,
        answers: { wallet_sendCalls: () => approval.promise },
      }),
    );
    await use("mock");
    act(() => result.current.send({ calls }));
    act(() => result.current.reset());
    expect(result.current.batch).toEqual({ status: "idle" });
    await act(async () => approval.resolve({ id: "0x1" }));
    expect(result.current.batch).toEqual({ status: "idle" });
  });

  test("gives up on a wallet that says nothing, but not on what it did after all", async () => {
    const approvals = [deferred<{ id: string }>(), deferred<{ id: string }>()];
    let asked = 0;
    const { result, use } = await open(
      () => useAtomicCalls({ timeoutMs: 1_000 }),
      mockWallet({
        eip5792Capabilities: atomic,
        answers: { wallet_sendCalls: () => approvals[asked++]?.promise },
      }),
    );
    await use("mock");
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    act(() => result.current.send({ calls }));
    await wait(999);
    expect(result.current.batch).toEqual({ status: "pending" });
    await wait(1);
    expect(result.current.batch).toMatchObject({
      status: "failed",
      error: { code: "E_CONNECT_TIMEOUT" },
    });
    // Without this, a user who approves late would be told to send it all again.
    await act(async () => approvals[0]?.resolve({ id: "0x1" }));
    await wait(0);
    expect(result.current.batch).toEqual({ status: "sent", id: "0x1" });

    act(() => result.current.send({ calls }));
    await wait(0);
    await act(async () => approvals[1]?.resolve({ id: "0x2" }));
    await wait(1_000);
    expect(result.current.batch).toEqual({ status: "sent", id: "0x2" });
  });

  test("can be sent again after it took too long, and then follows the new batch only", async () => {
    const approvals = [deferred<{ id: string }>(), deferred<{ id: string }>()];
    const wallet_sendCalls = vi.fn(
      () => approvals[wallet_sendCalls.mock.calls.length - 1]?.promise,
    );
    const { result, use } = await open(
      () => useAtomicCalls({ timeoutMs: 20 }),
      mockWallet({ eip5792Capabilities: atomic, answers: { wallet_sendCalls } }),
    );
    await use("mock");
    act(() => result.current.send({ calls }));
    await waitFor(() => expect(result.current.batch).toMatchObject({ status: "failed" }));
    act(() => result.current.send({ calls }));
    await waitFor(() => expect(wallet_sendCalls).toHaveBeenCalledTimes(2));
    await act(async () => approvals[0]?.resolve({ id: "0x1" }));
    expect(result.current.batch).not.toMatchObject({ status: "sent" });
    await act(async () => approvals[1]?.resolve({ id: "0x2" }));
    await waitFor(() => expect(result.current.batch).toEqual({ status: "sent", id: "0x2" }));
  });

  test("asks again what the wallet can do, because the batch may have upgraded the account", async () => {
    let status = "ready";
    const { result, use } = await open(
      () => ({ ...useAtomicCalls(), capabilities: useCapabilities() }),
      mockWallet({
        answers: {
          wallet_getCapabilities: () => batching(status),
          wallet_sendCalls: () => {
            status = "supported";
            return { id: "0x1" };
          },
        },
      }),
    );
    await use("mock");
    await waitFor(() => expect(result.current.capabilities).toMatchObject({ atomic: "ready" }));
    act(() => result.current.send({ calls }));
    await waitFor(() => expect(result.current.capabilities).toMatchObject({ atomic: "supported" }));
  });
});

describe("useDelegation", () => {
  test("follows the account from chain to chain, next to whether it can be upgraded", async () => {
    const wallet = eip5792Wallet({
      eip5792Capabilities: {
        "0x1": { atomic: { status: "supported" } },
        "0xaa36a7": { atomic: { status: "ready" } },
      },
    });
    const nodes = {
      [mainnet.id]: `0xef0100${DELEGATE.slice(2).toLowerCase()}`,
      [sepolia.id]: "0x",
    };
    const config = browser().load([wallet], { nodes });
    const { result } = renderHook(() => useDelegation(), { wrapper: inApp(config) });
    await waitFor(() => expect(result.current).toEqual({ status: "disconnected" }));
    await act(() => connect(config, { connector: find(config, "eip-5792") }));
    await waitFor(() =>
      expect(result.current).toEqual({
        status: "ready",
        delegation: { kind: "delegated-eoa", delegate: DELEGATE },
        atomic: "supported",
      }),
    );
    act(() => wallet.emitChainChanged(sepolia.id));
    await waitFor(() =>
      expect(result.current).toEqual({
        status: "ready",
        delegation: { kind: "eoa" },
        atomic: "ready",
      }),
    );
  });

  test("does not wait for a wallet that will not say what it can do", async () => {
    const silent = mockWallet({
      answers: { wallet_getCapabilities: () => new Promise(() => {}) },
    });
    const config = browser().load([silent], { nodes: { [mainnet.id]: "0x6080" } });
    const { result } = renderHook(() => useDelegation(), { wrapper: inApp(config) });
    await act(() => connect(config, { connector: find(config, "mock") }));
    await waitFor(() =>
      expect(result.current).toEqual({
        status: "ready",
        delegation: { kind: "contract" },
        atomic: undefined,
      }),
    );
  });
});

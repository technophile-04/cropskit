// @vitest-environment jsdom
import {
  type NetworkSwitch,
  type NetworkSwitchOptions,
  useNetworkSwitch,
  useWallet,
} from "@cropskit/react";
import { mockWallet, type MockWallet } from "@cropskit/testing";
import { act, render, renderHook } from "@testing-library/react";
import { type ReactNode, useEffect, useLayoutEffect } from "react";
import { describe, expect, onTestFinished, test, vi } from "vite-plus/test";
import { numberToHex } from "viem";
import type { CreateConnectorFn } from "wagmi";
import { connect } from "wagmi/actions";
import { mainnet, sepolia } from "wagmi/chains";
import { type App, browser, deferred, find, Providers } from "./app.tsx";

const inApp =
  (config: App) =>
  ({ children }: { children: ReactNode }) => <Providers config={config}>{children}</Providers>;

/** A wallet on mainnet whose user answers each request to switch when the test says so. */
function scripted(id = "mock") {
  const requests: { chainId: number; approve: () => void; fail: (error: Error) => void }[] = [];
  const wallet = mockWallet({
    id,
    onSwitchChain: (chainId) =>
      new Promise((approve, fail) => void requests.push({ chainId, approve, fail })),
  });
  return { wallet, requests };
}

const declined = Object.assign(new Error("User rejected the request."), { code: 4001 });
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

function fakeClock() {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
}

async function openWith(
  options: NetworkSwitchOptions | undefined,
  ...wallets: [MockWallet, ...MockWallet[]]
) {
  const config = browser().load(wallets);
  const { result, unmount } = renderHook(() => useNetworkSwitch(options), {
    wrapper: inApp(config),
  });
  const use = (id: string) => act(() => connect(config, { connector: find(config, id) }));
  /** Asks for a chain, and keeps what the promise said, if it said anything yet. */
  const ask = (chainId: number) => {
    const answers: boolean[] = [];
    act(() => void result.current.switchTo(chainId).then((answer) => answers.push(answer)));
    return answers;
  };
  return { config, result, use, ask, unmount };
}

const open = (...wallets: [MockWallet, ...MockWallet[]]) => openWith(undefined, ...wallets);

test("moves the wallet to a chain, and says when it is there", async () => {
  const { wallet, requests } = scripted();
  const { result, use, ask } = await open(wallet);
  await use("mock");
  expect(result.current).toMatchObject({ state: { status: "idle" }, current: { id: mainnet.id } });
  expect(result.current.chains.map(({ id }) => id)).toEqual([mainnet.id, sepolia.id]);

  const answers = ask(sepolia.id);
  expect(result.current.state).toEqual({ status: "pending", targetChainId: sepolia.id });
  expect(result.current.current).toMatchObject({ id: mainnet.id });

  await act(async () => requests[0]?.approve());
  expect(result.current.state).toEqual({ status: "switched", chainId: sepolia.id });
  expect(result.current.current).toMatchObject({ id: sepolia.id });
  expect(answers).toEqual([true]);
});

const settled = async (answers: boolean[]) => {
  await act(async () => {});
  return answers;
};

test("does nothing while disconnected, already asking, or already there", async () => {
  const { wallet, requests } = scripted();
  const { result, use, ask } = await open(wallet);
  expect(await settled(ask(sepolia.id))).toEqual([false]);
  expect(result.current.state).toEqual({ status: "idle" });
  expect(result.current.current).toBeUndefined();

  await use("mock");
  expect(await settled(ask(mainnet.id))).toEqual([false]);
  expect(result.current.state).toEqual({ status: "idle" });
  expect(requests).toEqual([]);

  const first = ask(sepolia.id);
  expect(await settled(ask(sepolia.id))).toEqual([false]);
  expect(await settled(ask(mainnet.id))).toEqual([false]);
  expect(requests).toHaveLength(1);
  expect(first).toEqual([]);
  expect(result.current.state).toEqual({ status: "pending", targetChainId: sepolia.id });
});

test("says why the wallet did not switch, and can ask again", async () => {
  const { wallet, requests } = scripted();
  const { result, use, ask } = await open(wallet);
  await use("mock");
  const answers = ask(sepolia.id);
  await act(async () => requests[0]?.fail(declined));
  expect(result.current.state).toMatchObject({
    status: "failed",
    targetChainId: sepolia.id,
    error: { code: "E_USER_REJECTED" },
  });
  expect(answers).toEqual([false]);

  const again = ask(sepolia.id);
  expect(result.current.state).toEqual({ status: "pending", targetChainId: sepolia.id });
  await act(async () => requests[1]?.approve());
  expect(again).toEqual([true]);
});

test("refuses a chain that is not in the config, whatever the wallet would do", async () => {
  const wallet = mockWallet();
  const switchChain = vi.fn(async () => sepolia);
  const permissive = Object.assign(
    ((setup) => Object.assign(wallet(setup), { switchChain })) satisfies CreateConnectorFn,
    wallet,
  );
  const { result, use, ask } = await open(permissive);
  await use("mock");
  const answers = ask(5);
  const failed = { status: "failed", targetChainId: 5, error: { code: "E_UNSUPPORTED_CHAIN" } };
  expect(result.current.state).toMatchObject(failed);
  await act(async () => wallet.emitChainChanged(5));
  expect(result.current.state).toMatchObject(failed);
  expect(answers).toEqual([false]);
  expect(switchChain).not.toHaveBeenCalled();
});

test.each([
  ["5 minutes", undefined, 300_000],
  ["the time it was given", { timeoutMs: 1_000 }, 1_000],
])("gives up on a silent wallet after %s", async (_, options, ms) => {
  const { wallet, requests } = scripted();
  const { result, use, ask } = await openWith(options, wallet);
  await use("mock");
  fakeClock();
  const answers = ask(sepolia.id);
  await wait(ms - 1);
  expect(result.current.state.status).toBe("pending");
  expect(answers).toEqual([]);
  await wait(1);
  expect(result.current.state).toMatchObject({
    status: "failed",
    targetChainId: sepolia.id,
    error: { code: "E_CONNECT_TIMEOUT" },
  });
  expect(answers).toEqual([false]);

  // The user declines long after. That is no news.
  await act(async () => requests[0]?.fail(declined));
  expect(result.current.state).toMatchObject({ error: { code: "E_CONNECT_TIMEOUT" } });
});

describe("the wallet has the last word", () => {
  test("follows a wallet that moves without answering", async () => {
    const { wallet, requests } = scripted();
    const { result, use, ask } = await open(wallet);
    await use("mock");
    fakeClock();
    const answers = ask(sepolia.id);
    await act(async () => wallet.emitChainChanged(sepolia.id));
    const switched = { status: "switched", chainId: sepolia.id };
    expect(result.current.state).toEqual(switched);
    expect(answers).toEqual([true]);
    expect(vi.getTimerCount()).toBe(0);
    // Whatever becomes of the prompt that is still open, the user is where they wanted to be.
    await act(async () => requests[0]?.fail(declined));
    expect(result.current.state).toEqual(switched);
  });

  test("follows a wallet that moves before it even returns", async () => {
    const wallet = mockWallet();
    const switchChain = async ({ chainId }: { chainId: number }) => {
      wallet.emitChainChanged(chainId);
      return sepolia;
    };
    const hasty = Object.assign(
      ((setup) => Object.assign(wallet(setup), { switchChain })) satisfies CreateConnectorFn,
      wallet,
    );
    const { result, use, ask } = await open(hasty);
    await use("mock");
    expect(await settled(ask(sepolia.id))).toEqual([true]);
    expect(result.current.state).toEqual({ status: "switched", chainId: sepolia.id });
  });

  test("keeps waiting while the wallet moves to another chain than the one it was asked for", async () => {
    const wallet = mockWallet({ chainId: 5, onSwitchChain: () => new Promise(() => {}) });
    const { result, use, ask } = await open(wallet);
    await use("mock");
    expect(result.current.current).toBeUndefined();
    const answers = ask(sepolia.id);
    await act(async () => wallet.emitChainChanged(mainnet.id));
    expect(result.current).toMatchObject({
      state: { status: "pending", targetChainId: sepolia.id },
      current: { id: mainnet.id },
    });
    expect(answers).toEqual([]);
  });

  test("forgets the switch once the wallet leaves that chain again", async () => {
    const { wallet } = scripted();
    const { result, use, ask } = await open(wallet);
    await use("mock");
    ask(sepolia.id);
    await act(async () => wallet.emitChainChanged(sepolia.id));
    act(() => wallet.emitChainChanged(mainnet.id));
    expect(result.current.state).toEqual({ status: "idle" });
    act(() => wallet.emitChainChanged(sepolia.id));
    expect(result.current.state).toEqual({ status: "idle" });
  });

  test("counts an approval that comes after the deadline", async () => {
    const { wallet, requests } = scripted();
    const { result, use, ask } = await openWith({ timeoutMs: 1_000 }, wallet);
    await use("mock");
    fakeClock();
    const answers = ask(sepolia.id);
    await wait(1_000);
    expect(result.current.state.status).toBe("failed");
    await act(async () => requests[0]?.approve());
    expect(result.current.state).toEqual({ status: "switched", chainId: sepolia.id });
    expect(answers).toEqual([false]);
  });
});

/** A wallet whose answers leave out the `chainChanged` event. `moves` is whether it does what it says. */
function silent({ moves }: { moves: boolean }) {
  let chainId: number = mainnet.id;
  const approval = deferred();
  const wallet = mockWallet({
    answers: {
      eth_chainId: () => numberToHex(chainId),
      wallet_switchEthereumChain: async ([target]) => {
        await approval.promise;
        if (moves) chainId = Number(target.chainId);
        return null;
      },
    },
  });
  return { wallet, approve: () => act(async () => approval.resolve()) };
}

describe("a wallet that approves without announcing its new chain", () => {
  const arrived = {
    state: { status: "switched", chainId: sepolia.id },
    current: { id: sepolia.id },
  };

  test("has switched if it is there when asked", async () => {
    const { wallet, approve } = silent({ moves: true });
    const { result, use, ask } = await open(wallet);
    await use("mock");
    const answers = ask(sepolia.id);
    await approve();
    await vi.waitFor(() => expect(result.current).toMatchObject(arrived));
    expect(answers).toEqual([true]);
  });

  test("has failed if it is not, without a wait for the deadline", async () => {
    const { wallet, approve } = silent({ moves: false });
    const { result, use, ask } = await open(wallet);
    await use("mock");
    const answers = ask(sepolia.id);
    await approve();
    await vi.waitFor(() =>
      expect(result.current).toMatchObject({
        state: { status: "failed", targetChainId: sepolia.id, error: { code: "E_INTERNAL" } },
        current: { id: mainnet.id },
      }),
    );
    expect(answers).toEqual([false]);
  });

  test("is still followed after the user cancelled", async () => {
    const { wallet, approve } = silent({ moves: true });
    const { result, use, ask } = await open(wallet);
    await use("mock");
    ask(sepolia.id);
    act(() => result.current.cancel());
    await approve();
    await vi.waitFor(() => expect(result.current.current).toMatchObject({ id: sepolia.id }));
    expect(result.current.state).toEqual({ status: "idle" });
  });
});

test("does not mistake another spelling of the address for another account", async () => {
  const { wallet, requests } = scripted();
  const { config, result, use, ask } = await open(wallet);
  await use("mock");
  const answers = ask(sepolia.id);
  // The mock wallet's own account, which it announces with the capitals of the checksum.
  const accounts = ["0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266"] as const;
  expect(config.state.connections.values().next().value?.accounts).not.toEqual(accounts);
  act(() => find(config, "mock").emitter.emit("change", { accounts }));
  expect(result.current.state).toEqual({ status: "pending", targetChainId: sepolia.id });
  await act(async () => requests[0]?.approve());
  expect(answers).toEqual([true]);
});

const BOB = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
type Page = Awaited<ReturnType<typeof open>>;

/** Every way that a switch stops being about whoever is connected now. */
const ENDINGS: [string, (page: Page, wallet: MockWallet) => unknown][] = [
  ["the user cancels", ({ result }) => act(() => result.current.cancel())],
  ["the account changes", (_, wallet) => act(() => wallet.emitAccountsChanged([BOB]))],
  ["another wallet with the same account takes over", ({ use }) => use("other")],
  ["the wallet disconnects", (_, wallet) => act(() => wallet.emitDisconnect())],
];

/** A page with a switch under way, in an app with a second wallet. */
async function asking(options?: NetworkSwitchOptions) {
  const { wallet, requests } = scripted();
  const page = await openWith(options, wallet, mockWallet({ id: "other" }));
  await page.use("mock");
  fakeClock();
  const answers = page.ask(sepolia.id);
  return { page, wallet, requests, answers };
}

describe.each(ENDINGS)("once %s", (_, end) => {
  test("a pending switch is off, and a late answer changes nothing", async () => {
    const { page, wallet, requests, answers } = await asking();
    await end(page, wallet);
    await wait(0);
    expect(page.result.current.state).toEqual({ status: "idle" });
    expect(answers).toEqual([false]);
    expect(vi.getTimerCount()).toBe(0);
    await act(async () => requests[0]?.fail(declined));
    expect(page.result.current.state).toEqual({ status: "idle" });
  });

  test("a failure is forgotten", async () => {
    const { page, wallet, requests } = await asking();
    await act(async () => requests[0]?.fail(declined));
    expect(page.result.current.state.status).toBe("failed");
    await end(page, wallet);
    expect(page.result.current.state).toEqual({ status: "idle" });
  });

  test("a finished switch is forgotten", async () => {
    const { page, wallet, requests } = await asking();
    await act(async () => requests[0]?.approve());
    expect(page.result.current.state.status).toBe("switched");
    await end(page, wallet);
    expect(page.result.current.state).toEqual({ status: "idle" });
  });
});

describe("a switch the user gave up on", () => {
  test("cannot fail the one that came after it", async () => {
    const { wallet, requests } = scripted();
    const { result, use, ask } = await open(wallet);
    await use("mock");
    ask(sepolia.id);
    act(() => result.current.cancel());
    const answers = ask(sepolia.id);
    await act(async () => requests[0]?.fail(declined));
    expect(result.current.state).toEqual({ status: "pending", targetChainId: sepolia.id });
    await act(async () => requests[1]?.approve());
    expect(answers).toEqual([true]);
  });

  test("cannot use up the time of the one that came after it", async () => {
    const { wallet } = scripted();
    const { result, use, ask } = await openWith({ timeoutMs: 1_000 }, wallet);
    await use("mock");
    fakeClock();
    ask(sepolia.id);
    await wait(600);
    act(() => result.current.cancel());
    ask(sepolia.id);
    await wait(999);
    expect(result.current.state.status).toBe("pending");
    await wait(1);
    expect(result.current.state.status).toBe("failed");
  });

  test("moves the wallet if they approve after all, without a claim of success", async () => {
    const { wallet, requests } = scripted();
    const { result, use, ask } = await open(wallet);
    await use("mock");
    ask(sepolia.id);
    act(() => result.current.cancel());
    await act(async () => requests[0]?.approve());
    expect(result.current).toMatchObject({
      state: { status: "idle" },
      current: { id: sepolia.id },
    });
  });
});

/** Asks for a chain that the app does not have, before the effects of its parent run. */
const AsksAtOnce = ({ name, switchTo }: { name: string; switchTo: NetworkSwitch["switchTo"] }) => {
  useLayoutEffect(() => void switchTo(5), [name, switchTo]);
  return null;
};

describe("onError", () => {
  test("hears once why the wallet did not switch, and nothing of a switch that works", async () => {
    const { wallet, requests } = scripted();
    const onError = vi.fn();
    const { result, use, ask } = await openWith({ onError }, wallet);
    await use("mock");
    ask(sepolia.id);
    await act(async () => requests[0]?.fail(declined));
    const { state } = result.current;
    expect(state).toMatchObject({ status: "failed", error: { code: "E_USER_REJECTED" } });
    expect(onError.mock.calls).toEqual([["error" in state && state.error]]);

    ask(sepolia.id);
    await act(async () => requests[1]?.approve());
    expect(result.current.state.status).toBe("switched");
    expect(onError).toHaveBeenCalledTimes(1);
  });

  test("hears of a chain that is not in the config", async () => {
    const onError = vi.fn();
    const { use, ask } = await openWith({ onError }, mockWallet());
    await use("mock");
    ask(5);
    expect(onError.mock.calls).toEqual([
      [expect.objectContaining({ code: "E_UNSUPPORTED_CHAIN" })],
    ]);
  });

  test("hears of a silent wallet at the deadline, and not again when the user declines later", async () => {
    const { wallet, requests } = scripted();
    const onError = vi.fn();
    const { use, ask } = await openWith({ onError, timeoutMs: 1_000 }, wallet);
    await use("mock");
    fakeClock();
    ask(sepolia.id);
    await wait(999);
    expect(onError).not.toHaveBeenCalled();
    await wait(1);
    await act(async () => requests[0]?.fail(declined));
    expect(onError.mock.calls).toEqual([[expect.objectContaining({ code: "E_CONNECT_TIMEOUT" })]]);
  });

  test("hears of a wallet that approves and stays where it was", async () => {
    const { wallet, approve } = silent({ moves: false });
    const onError = vi.fn();
    const { use, ask } = await openWith({ onError }, wallet);
    await use("mock");
    ask(sepolia.id);
    await approve();
    await vi.waitFor(() => expect(onError).toHaveBeenCalled());
    expect(onError.mock.calls).toEqual([[expect.objectContaining({ code: "E_INTERNAL" })]]);
  });

  test.each<[string, (page: Page, wallet: MockWallet) => unknown]>([
    ...ENDINGS,
    ["the component is gone", ({ unmount }) => unmount()],
  ])("hears nothing once %s, whatever the wallet still says", async (_, end) => {
    const onError = vi.fn();
    const { page, wallet, requests } = await asking({ onError });
    await end(page, wallet);
    await act(async () => requests[0]?.fail(declined));
    await wait(5 * 60_000);
    expect(onError).not.toHaveBeenCalled();
  });

  test("hears nothing of a switch that made way for a newer one", async () => {
    const onError = vi.fn();
    const { page, requests } = await asking({ onError });
    act(() => page.result.current.cancel());
    page.ask(sepolia.id);
    await act(async () => requests[0]?.fail(declined));
    expect(onError).not.toHaveBeenCalled();
    await act(async () => requests[1]?.fail(declined));
    expect(onError).toHaveBeenCalledTimes(1);
  });

  test.each<
    [string, number, (requests: ReturnType<typeof scripted>["requests"]) => Promise<unknown>]
  >([
    ["an unsupported chain", 5, async () => {}],
    ["a wallet that declines", sepolia.id, async ([request]) => request?.fail(declined)],
    ["the deadline", sepolia.id, () => vi.advanceTimersByTimeAsync(1_000)],
  ])("may throw after %s, which changes nothing about the switch", async (_, chainId, fail) => {
    const { wallet, requests } = scripted();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    onTestFinished(() => logged.mockRestore());
    const bug = new Error("The toaster is on fire.");
    const onError = vi.fn(() => {
      throw bug;
    });
    const { result, use, ask } = await openWith({ onError, timeoutMs: 1_000 }, wallet);
    await use("mock");
    fakeClock();
    const answers = ask(chainId);
    await act(async () => {
      await fail(requests);
    });
    expect(await settled(answers)).toEqual([false]);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(result.current.state.status).toBe("failed");
    expect(logged.mock.calls).toEqual([[expect.stringContaining("onError"), bug]]);
  });

  test("may ask again at once", async () => {
    const { wallet, requests } = scripted();
    const config = browser().load([wallet]);
    const { result } = renderHook(
      () => {
        const network: NetworkSwitch = useNetworkSwitch({
          onError: () => void network.switchTo(sepolia.id),
        });
        return network;
      },
      { wrapper: inApp(config) },
    );
    await act(() => connect(config, { connector: find(config, "mock") }));
    act(() => void result.current.switchTo(sepolia.id));
    await act(async () => requests[0]?.fail(declined));
    expect(requests).toHaveLength(2);
    expect(result.current.state).toEqual({ status: "pending", targetChainId: sepolia.id });
  });

  test("is the latest one for a child that asks in a layout effect", async () => {
    const config = browser().load([mockWallet()]);
    const heard: string[] = [];
    const Parent = ({ name }: { name: string }) => {
      const { switchTo } = useNetworkSwitch({ onError: () => void heard.push(name) });
      return <AsksAtOnce name={name} switchTo={switchTo} />;
    };
    const { rerender } = render(<Parent name="first" />, { wrapper: inApp(config) });
    await act(() => connect(config, { connector: find(config, "mock") }));
    rerender(<Parent name="second" />);
    expect(heard).toEqual(["second"]);
  });

  test("may be a new function on every render, in Strict Mode too", async () => {
    const { wallet, requests } = scripted();
    const config = browser().load([wallet]);
    const heard: string[] = [];
    const { result, rerender } = renderHook(
      ({ name }) =>
        useNetworkSwitch({ onError: ({ code }) => void heard.push(`${name}: ${code}`) }),
      {
        wrapper: inApp(config),
        initialProps: { name: "first" },
        reactStrictMode: true,
      },
    );
    await act(() => connect(config, { connector: find(config, "mock") }));
    const { switchTo } = result.current;
    act(() => void switchTo(sepolia.id));
    rerender({ name: "second" });
    expect(result.current.switchTo).toBe(switchTo);
    expect(result.current.state).toEqual({ status: "pending", targetChainId: sepolia.id });
    await act(async () => requests[0]?.fail(declined));
    rerender({ name: "third" });
    expect(heard).toEqual(["second: E_USER_REJECTED"]);
  });
});

const Restored = () => useWallet().status;

describe("a component", () => {
  test("asks nothing and starts no timer until it is told to switch", async () => {
    const wallet = mockWallet();
    const request = vi.spyOn(wallet.provider, "request");
    const fetched = vi.spyOn(globalThis, "fetch");
    onTestFinished(() => fetched.mockRestore());
    const config = browser().load([wallet]);
    const seen: NetworkSwitch[] = [];
    const Switching = () => {
      const network = useNetworkSwitch();
      useEffect(() => void seen.push(network));
      return null;
    };
    const { rerender } = render(<Restored />, { wrapper: inApp(config) });
    await act(() => connect(config, { connector: find(config, "mock") }));
    // Only what the hook itself does counts, not the session that `useWallet` restores.
    request.mockClear();
    fakeClock();
    rerender([<Restored key="restored" />, <Switching key="switching" />]);
    await wait(0);
    expect(seen.at(-1)).toMatchObject({ state: { status: "idle" }, current: { id: mainnet.id } });
    expect(vi.getTimerCount()).toBe(0);
    expect(request).not.toHaveBeenCalled();
    expect(fetched).not.toHaveBeenCalled();
  });

  test("that goes away stops waiting", async () => {
    const { wallet, requests } = scripted();
    const { use, ask, unmount } = await open(wallet);
    await use("mock");
    fakeClock();
    const answers = ask(sepolia.id);
    unmount();
    await wait(0);
    expect(answers).toEqual([false]);
    expect(vi.getTimerCount()).toBe(0);
    await act(async () => requests[0]?.approve());
    expect(answers).toEqual([false]);
  });

  test("that is gone cannot ask the wallet anymore", async () => {
    const { wallet, requests } = scripted();
    const { config, result, use, unmount } = await open(wallet);
    await use("mock");
    const { switchTo } = result.current;
    unmount();
    fakeClock();
    const subscribe = vi.spyOn(config, "subscribe");
    expect(await switchTo(sepolia.id)).toBe(false);
    expect(requests).toEqual([]);
    expect(subscribe).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  test.each([false, true])("can ask in a layout effect (Strict Mode: %s)", async (isStrict) => {
    const config = browser().load([mockWallet()]);
    const answers: boolean[] = [];
    const Eager = () => {
      const { switchTo } = useNetworkSwitch();
      useLayoutEffect(() => {
        void switchTo(sepolia.id).then((answer) => answers.push(answer));
      }, [switchTo]);
      return null;
    };
    const { rerender } = render(<Restored />, {
      wrapper: inApp(config),
      reactStrictMode: isStrict,
    });
    await act(() => connect(config, { connector: find(config, "mock") }));
    rerender([<Restored key="restored" />, <Eager key="eager" />]);
    await vi.waitFor(() => expect(answers).toContain(true));
  });

  test("works in Strict Mode, and gets the same functions on every render", async () => {
    const config = browser().load([mockWallet()]);
    const { result, rerender } = renderHook(() => useNetworkSwitch(), {
      wrapper: ({ children }) => <Providers config={config}>{children}</Providers>,
      reactStrictMode: true,
    });
    await act(() => connect(config, { connector: find(config, "mock") }));
    const { switchTo, cancel } = result.current;
    rerender();
    expect([result.current.switchTo, result.current.cancel]).toEqual([switchTo, cancel]);
    expect(await act(() => switchTo(sepolia.id))).toBe(true);
    expect(result.current.state).toEqual({ status: "switched", chainId: sepolia.id });
  });
});

// @vitest-environment jsdom
import { projectWalletState } from "@cropskit/core";
import { useConnectFlow } from "@cropskit/react";
import { lockedWallet, mockWallet, rejectingWallet } from "@cropskit/testing";
import { act, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from "vite-plus/test";
import type { Connector, CreateConnectorFn } from "wagmi";
import { type App, browser, find, Providers } from "./app.tsx";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

type FlowOptions = Parameters<typeof useConnectFlow>[0];

function start(connectors: CreateConnectorFn[], options?: FlowOptions) {
  const config = browser().load(connectors);
  const { result, rerender, unmount } = renderHook(() => useConnectFlow(options), {
    wrapper: ({ children }) => (
      <StrictMode>
        <Providers config={config}>{children}</Providers>
      </StrictMode>
    ),
  });
  return {
    config,
    rerender,
    unmount,
    attempt: () => result.current.attempt,
    connect: (id: string) => act(() => result.current.connect(find(config, id))),
    cancel: () => act(() => result.current.cancel()),
    retry: () => act(() => result.current.retry()),
    reset: () => act(() => result.current.reset()),
  };
}

const connectedIds = ({ state }: App) =>
  [...state.connections.values()].map(({ connector }) => connector.id);

/** Every wallet the app was ever connected to, so that a passing glimpse counts too. */
function history(config: App) {
  const ids: string[] = [];
  config.subscribe(
    ({ connections, current }) => (current === null ? undefined : connections.get(current)),
    (connection) => {
      if (connection) ids.push(connection.connector.id);
    },
  );
  return ids;
}

/** The extension `wagmi` discovers by itself, with a prompt that takes the user a second. */
function installed() {
  const extension = mockWallet({ rdns: "org.example.one", connectDelayMs: 1_000 });
  onTestFinished(extension.announce());
  const flow = start([mockWallet()]);
  return { ...flow, seen: history(flow.config) };
}

/** A pairing wallet: it reports a URI to scan before it connects, as WalletConnect does. */
const pairing =
  (connectorFn: CreateConnectorFn, uris: string[]): CreateConnectorFn =>
  (setup) => {
    const connector = connectorFn(setup);
    const original = connector.connect.bind(connector);
    const patch: Partial<Connector> = {
      connect(parameters) {
        setup.emitter.emit("message", { type: "display_uri", data: uris.shift() });
        return original(parameters);
      },
    };
    return Object.assign(connector, patch);
  };

describe("useConnectFlow", () => {
  test("is pending while the wallet asks, then idle with the wallet connected", async () => {
    const flow = start([mockWallet({ connectDelayMs: 1_000 })]);
    expect(flow.attempt()).toEqual({ status: "idle" });
    flow.connect("mock");
    expect(flow.attempt()).toMatchObject({
      status: "pending",
      connector: { id: "mock" },
      delayed: false,
    });
    await wait(1_000);
    expect(flow.attempt()).toEqual({ status: "idle" });
    expect(projectWalletState(flow.config)).toMatchObject({ status: "connected" });
    expect(vi.getTimerCount()).toBe(0);
  });

  test("reports why it failed, and can be dismissed", async () => {
    const flow = start([rejectingWallet()]);
    flow.connect("rejecting");
    await wait();
    expect(flow.attempt()).toMatchObject({
      status: "failed",
      connector: { id: "rejecting" },
      error: { code: "E_USER_REJECTED" },
    });
    flow.reset();
    expect(flow.attempt()).toEqual({ status: "idle" });
  });

  test("retries the wallet that failed", async () => {
    const options = { failOnConnect: new Error("Not now.") };
    const flow = start([mockWallet(options)]);
    flow.connect("mock");
    await wait();
    expect(flow.attempt()).toMatchObject({ status: "failed" });

    Reflect.deleteProperty(options, "failOnConnect");
    flow.retry();
    expect(flow.attempt()).toMatchObject({ status: "pending", connector: { id: "mock" } });
    await wait();
    expect(flow.attempt()).toEqual({ status: "idle" });
    expect(connectedIds(flow.config)).toEqual(["mock"]);
  });

  test("says when the wallet is taking long, after 4 seconds", async () => {
    const flow = start([lockedWallet()]);
    flow.connect("locked");
    await wait(3_999);
    expect(flow.attempt()).toMatchObject({ status: "pending", delayed: false });
    await wait(1);
    expect(flow.attempt()).toMatchObject({ status: "pending", delayed: true });
  });

  test("each attempt has its own hint and deadline", async () => {
    const flow = start([lockedWallet({ id: "a" }), lockedWallet({ id: "b" })], {
      delayedMs: 1_000,
      timeoutMs: 2_000,
    });
    flow.connect("a");
    await wait(900);
    flow.connect("b");
    await wait(900);
    expect(flow.attempt()).toMatchObject({ connector: { id: "b" }, delayed: false });
    await wait(100);
    expect(flow.attempt()).toMatchObject({ connector: { id: "b" }, delayed: true });
    await wait(999);
    expect(flow.attempt()).toMatchObject({ status: "pending" });
    await wait(1);
    expect(flow.attempt()).toMatchObject({
      status: "failed",
      connector: { id: "b" },
      error: { code: "E_CONNECT_TIMEOUT" },
    });
  });

  test("gives up by itself, even without options", async () => {
    const flow = start([lockedWallet()]);
    flow.connect("locked");
    await wait(10 * 60_000);
    expect(flow.attempt()).toMatchObject({ error: { code: "E_CONNECT_TIMEOUT" } });
  });

  test("carries the pairing URI, and a fresh one after a retry", async () => {
    const flow = start([pairing(lockedWallet(), ["wc:first", "wc:second"])]);
    flow.connect("locked");
    expect(flow.attempt()).toMatchObject({ status: "pending", uri: "wc:first" });
    flow.retry();
    expect(flow.attempt()).toMatchObject({ status: "pending", uri: "wc:second" });
  });

  test("asks once when the user clicks a wallet twice", async () => {
    const flow = start([mockWallet({ connectDelayMs: 1_000 })]);
    flow.connect("mock");
    const { attempt } = flow;
    const first = attempt();
    flow.connect("mock");
    await wait();
    expect(attempt()).toBe(first);
    await wait(1_000);
    expect(connectedIds(flow.config)).toEqual(["mock"]);
  });

  test("does nothing for the wallet that is already connected", async () => {
    const wallet = mockWallet();
    const flow = start([wallet]);
    flow.connect("mock");
    await wait();
    flow.connect("mock");
    expect(flow.attempt()).toEqual({ status: "idle" });
    await wait();
    expect(flow.attempt()).toEqual({ status: "idle" });
    expect(wallet.promptCount()).toBe(1);
  });
});

describe("onError", () => {
  test("hears once why each attempt failed, and nothing of one that works", async () => {
    const wallet = { failOnConnect: new Error("Not now.") };
    const onError = vi.fn();
    const flow = start([mockWallet(wallet)], { onError });
    flow.connect("mock");
    await wait();
    const attempt = flow.attempt();
    expect(attempt.status).toBe("failed");
    expect(onError.mock.calls).toEqual([["error" in attempt && attempt.error]]);
    flow.retry();
    await wait();
    expect(onError).toHaveBeenCalledTimes(2);

    Reflect.deleteProperty(wallet, "failOnConnect");
    flow.retry();
    await wait();
    expect(connectedIds(flow.config)).toEqual(["mock"]);
    expect(onError).toHaveBeenCalledTimes(2);
  });

  test("hears of a silent wallet at the deadline", async () => {
    const onError = vi.fn();
    const flow = start([lockedWallet()], { onError, timeoutMs: 1_000 });
    flow.connect("locked");
    await wait(999);
    expect(onError).not.toHaveBeenCalled();
    await wait(5 * 60_000);
    expect(onError.mock.calls).toEqual([[expect.objectContaining({ code: "E_CONNECT_TIMEOUT" })]]);
  });

  test.each<[string, (flow: ReturnType<typeof start>) => void]>([
    ["the user cancels", (flow) => flow.cancel()],
    ["the user chooses another wallet", (flow) => flow.connect("other")],
    ["the component is gone", (flow) => flow.unmount()],
  ])("hears nothing once %s", async (_, end) => {
    const onError = vi.fn();
    const failOnConnect = new Error("Not now.");
    const flow = start(
      [mockWallet({ failOnConnect, connectDelayMs: 1_000 }), mockWallet({ id: "other" })],
      { onError },
    );
    flow.connect("mock");
    await wait(500);
    end(flow);
    await wait(5 * 60_000);
    expect(onError).not.toHaveBeenCalled();
  });

  test("may be a new function on every render", async () => {
    const heard: string[] = [];
    const options: FlowOptions = { onError: () => void heard.push("first") };
    const flow = start([lockedWallet()], options);
    flow.connect("locked");
    const pending = flow.attempt();
    options.onError = () => void heard.push("second");
    flow.rerender();
    expect(flow.attempt()).toBe(pending);
    await wait(5 * 60_000);
    options.onError = () => void heard.push("third");
    flow.rerender();
    expect(heard).toEqual(["second"]);
  });

  test.each([
    ["the wallet declines", rejectingWallet({ id: "mock" })],
    ["the deadline", lockedWallet({ id: "mock" })],
  ])("may throw after %s, which changes nothing about the attempt", async (_, wallet) => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    onTestFinished(() => logged.mockRestore());
    const bug = new Error("The toaster is on fire.");
    const onError = vi.fn(() => {
      throw bug;
    });
    const flow = start([wallet], { onError, timeoutMs: 1_000 });
    flow.connect("mock");
    await wait(1_000);
    expect(flow.attempt().status).toBe("failed");
    expect(onError).toHaveBeenCalledTimes(1);
    expect(logged.mock.calls).toEqual([[expect.stringContaining("onError"), bug]]);
  });
});

/** An app that replaces its wagmi config, as one that adds a chain at runtime does. */
test("onError hears nothing of an attempt that an older config had under way", async () => {
  const onError = vi.fn();
  let config = browser().load([lockedWallet()]);
  const { result, rerender } = renderHook(() => useConnectFlow({ onError, timeoutMs: 1_000 }), {
    wrapper: ({ children }) => <Providers config={config}>{children}</Providers>,
  });
  act(() => result.current.connect(find(config, "locked")));
  config = browser().load([lockedWallet()]);
  rerender();
  expect(result.current.attempt).toEqual({ status: "idle" });
  await wait(1_000);
  expect(onError).not.toHaveBeenCalled();

  act(() => result.current.connect(find(config, "locked")));
  await wait(1_000);
  expect(onError.mock.calls).toEqual([[expect.objectContaining({ code: "E_CONNECT_TIMEOUT" })]]);
});

test("onError may be async, and what it rejects with is only logged", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  onTestFinished(() => logged.mockRestore());
  const bug = new Error("The toaster is on fire.");
  const flow = start([rejectingWallet()], { onError: () => Promise.reject(bug) });
  flow.connect("rejecting");
  await wait();
  expect(flow.attempt().status).toBe("failed");
  expect(logged.mock.calls).toEqual([[expect.stringContaining("onError"), bug]]);
});

describe("an approval that comes too late", () => {
  test("is turned down after the user cancelled", async () => {
    const flow = start([mockWallet({ connectDelayMs: 1_000 })]);
    const seen = history(flow.config);
    flow.connect("mock");
    await wait(500);
    flow.cancel();
    expect(flow.attempt()).toEqual({ status: "idle" });
    await wait();
    // Nothing is left waiting, in `wagmi` either.
    expect(flow.config.state.status).toBe("disconnected");

    await wait(1_000);
    expect(seen).toEqual([]);
    expect(await find(flow.config, "mock").isAuthorized()).toBe(false);
  });

  test("cannot replace the wallet the user chose instead", async () => {
    const flow = start([mockWallet({ id: "slow", connectDelayMs: 1_000 }), mockWallet()]);
    const seen = history(flow.config);
    flow.connect("slow");
    await wait(100);
    flow.connect("mock");
    await wait(2_000);
    expect(seen).toEqual(["mock"]);
    expect(connectedIds(flow.config)).toEqual(["mock"]);
    expect(flow.attempt()).toEqual({ status: "idle" });
  });

  test("still counts when the user retried, and the wallet kept its first prompt open", async () => {
    const flow = start([mockWallet({ connectDelayMs: 1_000 })]);
    flow.connect("mock");
    await wait(500);
    flow.retry();
    await wait();
    // The wallet refuses a second prompt, and our message asks the user to finish the first.
    expect(flow.attempt()).toMatchObject({ status: "failed", error: { code: "E_WALLET_LOCKED" } });
    await wait(500);
    expect(connectedIds(flow.config)).toEqual(["mock"]);
    expect(flow.attempt()).toEqual({ status: "idle" });
  });

  test("still counts while we are telling the user that the wallet did not answer", async () => {
    const flow = start([mockWallet({ connectDelayMs: 1_000 })], { timeoutMs: 500 });
    flow.connect("mock");
    await wait(500);
    expect(flow.attempt()).toMatchObject({ error: { code: "E_CONNECT_TIMEOUT" } });
    await wait(500);
    expect(connectedIds(flow.config)).toEqual(["mock"]);
    expect(flow.attempt()).toEqual({ status: "idle" });
  });

  test("leaves the session of a second, faster approval alone", async () => {
    let calls = 0;
    const wallet = mockWallet();
    // Both requests reach the wallet, and it answers the first one last.
    const outOfOrder: CreateConnectorFn = (setup) => {
      const connector = wallet(setup);
      const original = connector.connect.bind(connector);
      const patch: Partial<Connector> = {
        async connect(parameters) {
          calls += 1;
          if (calls === 1) await new Promise((resolve) => setTimeout(resolve, 1_000));
          return original(parameters);
        },
      };
      return Object.assign(connector, patch);
    };
    const flow = start([outOfOrder]);
    flow.connect("mock");
    await wait(100);
    flow.retry();
    await wait();
    expect(connectedIds(flow.config)).toEqual(["mock"]);
    await wait(2_000);
    expect(connectedIds(flow.config)).toEqual(["mock"]);
    expect(await find(flow.config, "mock").isAuthorized()).toBe(true);
    expect(flow.attempt()).toEqual({ status: "idle" });
  });

  describe("from a browser extension, which also reports it as an event", () => {
    test("is turned down after the user cancelled", async () => {
      const flow = installed();
      await wait();
      flow.connect("org.example.one");
      await wait(500);
      flow.cancel();
      await wait(2_000);
      expect(flow.seen).toEqual([]);
    });

    test("cannot replace the wallet the user chose instead", async () => {
      const flow = installed();
      await wait();
      flow.connect("org.example.one");
      await wait(500);
      flow.connect("mock");
      await wait(2_000);
      expect(flow.seen).toEqual(["mock"]);
    });

    test("counts when the user cancelled but then chose that wallet again", async () => {
      const flow = installed();
      await wait();
      flow.connect("org.example.one");
      await wait(500);
      flow.cancel();
      flow.connect("org.example.one");
      await wait(2_000);
      expect(connectedIds(flow.config)).toEqual(["org.example.one"]);
      expect(flow.attempt()).toEqual({ status: "idle" });
    });

    test("leaves the wallet able to connect the app from its own side later", async () => {
      const extension = mockWallet({ rdns: "org.example.one" });
      onTestFinished(extension.announce());
      const flow = start([]);
      await wait();
      flow.connect("org.example.one");
      flow.cancel();
      await wait(500);
      expect(connectedIds(flow.config)).toEqual([]);
      extension.emitAccountsChanged(["0x70997970C51812dc3A010C7d01b50e0d17dc79C8"]);
      await wait();
      expect(connectedIds(flow.config)).toEqual(["org.example.one"]);
    });
  });
});

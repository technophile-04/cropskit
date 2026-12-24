// @vitest-environment jsdom
import type { WalletState } from "@cropskit/core";
import { CropsKitSession, useWallet } from "@cropskit/react";
import { hungAuthorizedWallet, mockWallet, wrongChainWallet } from "@cropskit/testing";
import { act, render, screen } from "@testing-library/react";
import { Profiler, StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { type CreateConnectorFn, useConnection } from "wagmi";
import { connect } from "wagmi/actions";
import { type App, browser, find, Providers } from "./app.tsx";

const ALICE = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const BOB = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const use = (config: App, id: string) => connect(config, { connector: find(config, id) });
const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

const WagmiHeader = () => <p>{useConnection().address ?? "none"}</p>;

/** A component that reports every Wallet State it put on screen. */
function watcher() {
  const seen: WalletState[] = [];
  function Watcher() {
    const wallet = useWallet();
    return (
      <Profiler id="wallet" onRender={() => void seen.push(wallet)}>
        <p>{wallet.status}</p>
      </Profiler>
    );
  }
  return { Watcher, statuses: () => seen.map(({ status }) => status), last: () => seen.at(-1) };
}

/** A reload after the user last connected `recent`. */
async function reloadAfterUsing(recent: string, wallets: CreateConnectorFn[]): Promise<App> {
  const { load } = browser();
  await use(load(wallets), recent);
  return load(wallets);
}

describe("useWallet", () => {
  test("follows the wallet through connecting, switching account and leaving", async () => {
    const wallet = mockWallet({ accounts: [ALICE] });
    const config = browser().load([wallet]);
    const { Watcher, last } = watcher();
    render(<Watcher />, { wrapper: (props) => <Providers config={config} {...props} /> });
    await settle();
    expect(last()).toEqual({ status: "disconnected" });

    await act(() => use(config, "mock"));
    expect(last()).toMatchObject({ status: "connected", address: ALICE, chain: { id: 1 } });
    act(() => wallet.emitAccountsChanged([BOB]));
    expect(last()).toMatchObject({ status: "connected", address: BOB });
    act(() => wallet.emitChainChanged(5));
    expect(last()).toMatchObject({ status: "unsupported-chain", address: BOB, chainId: 5 });
    act(() => wallet.emitAccountsChanged([]));
    expect(last()).toEqual({ status: "disconnected" });
  });

  test("goes from loading straight to connected on a reload, never through disconnected", async () => {
    const config = await reloadAfterUsing("mock", [mockWallet()]);
    const { Watcher, statuses } = watcher();
    render(<Watcher />, { wrapper: (props) => <Providers config={config} {...props} /> });
    await settle();
    expect(statuses()).toEqual(["loading", "connected"]);
  });

  test("goes from loading to disconnected when there is nothing to restore", async () => {
    const { Watcher, statuses } = watcher();
    const config = browser().load([mockWallet({ isAuthorized: true })]);
    render(<Watcher />, { wrapper: (props) => <Providers config={config} {...props} /> });
    await settle();
    expect(statuses()).toEqual(["loading", "disconnected"]);
  });

  test("restores only the last-used of three authorized wallets", async () => {
    const wallets = ["a", "b", "c"].map((id) => mockWallet({ id, isAuthorized: true }));
    const config = await reloadAfterUsing("b", wallets);
    const { Watcher, last } = watcher();
    render(<Watcher />, { wrapper: (props) => <Providers config={config} {...props} /> });
    await settle();
    expect(last()).toMatchObject({ status: "connected", connector: { id: "b" } });
    expect(config.state.connections.size).toBe(1);
  });

  test("stops loading when the last-used wallet never answers", async () => {
    const { load } = browser();
    await use(load([mockWallet({ id: "hung" })]), "hung");
    const config = load([hungAuthorizedWallet()]);
    const { Watcher, statuses } = watcher();
    render(<Watcher />, { wrapper: (props) => <Providers config={config} {...props} /> });
    await settle(2_900);
    expect(statuses()).toEqual(["loading"]);
    await settle(200);
    expect(statuses()).toEqual(["loading", "disconnected"]);
  });

  test("shows a wallet the user connects while the last one is still loading", async () => {
    const { load } = browser();
    await use(load([mockWallet({ id: "hung" })]), "hung");
    const config = load([hungAuthorizedWallet(), mockWallet()]);
    const { Watcher, statuses } = watcher();
    render(<Watcher />, { wrapper: (props) => <Providers config={config} {...props} /> });
    await settle(100);
    await act(() => use(config, "mock"));
    expect(statuses()).toEqual(["loading", "connected"]);
    await settle(5_000);
    expect(statuses()).toEqual(["loading", "connected"]);
  });

  test("does not render again for changes that leave the Wallet State as it was", async () => {
    const config = browser().load([wrongChainWallet()]);
    const { Watcher, statuses } = watcher();
    render(<Watcher />, { wrapper: (props) => <Providers config={config} {...props} /> });
    await settle();
    await act(() => use(config, "wrong-chain"));
    const before = statuses();
    act(() => config.setState((state) => ({ ...state, chainId: 11_155_111 })));
    act(() => config.setState((state) => ({ ...state, connections: new Map(state.connections) })));
    expect(statuses()).toEqual(before);
  });

  test("is not loading again for a component that mounts later", async () => {
    const config = browser().load([mockWallet()]);
    const early = watcher();
    const late = watcher();
    const { rerender } = render(
      <Providers config={config}>
        <early.Watcher />
      </Providers>,
    );
    await settle();
    rerender(
      <Providers config={config}>
        <early.Watcher />
        <late.Watcher />
      </Providers>,
    );
    await settle();
    expect(late.statuses()).toEqual(["disconnected"]);
  });

  test("reopens the wallet once under StrictMode, however many components ask", async () => {
    let reopened = 0;
    const wallet = mockWallet();
    const counting: CreateConnectorFn = (setup) => {
      const connector = wallet(setup);
      const original = connector.isAuthorized.bind(connector);
      return Object.assign(connector, {
        isAuthorized() {
          reopened += 1;
          return original();
        },
      });
    };
    const config = await reloadAfterUsing("mock", [counting]);
    const { Watcher, last } = watcher();
    render(
      <StrictMode>
        <Providers config={config}>
          <CropsKitSession />
          <Watcher />
          <Watcher />
        </Providers>
      </StrictMode>,
    );
    await settle();
    expect(last()).toMatchObject({ status: "connected" });
    expect(reopened).toBe(1);
  });

  test("warns when `ssr: true` is missing, because wagmi then drops wallets on a render", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { Watcher } = watcher();
    const right = browser().load([]);
    render(
      <Providers config={right}>
        <Watcher />
      </Providers>,
    );
    expect(warn).not.toHaveBeenCalled();

    const wrong = browser().load([], { ssr: false });
    render(
      <Providers config={wrong}>
        <Watcher />
        <Watcher />
      </Providers>,
    );
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("`ssr: true`"));
    await settle();
  });
});

describe("CropsKitSession", () => {
  test("restores the session for an app that reads it through wagmi alone", async () => {
    const config = await reloadAfterUsing("mock", [mockWallet({ accounts: [ALICE] })]);
    const { container } = render(
      <Providers config={config}>
        <CropsKitSession />
        <WagmiHeader />
      </Providers>,
    );
    await settle();
    expect(screen.getByText(ALICE)).toBeTruthy();
    // Nothing of ours is in the page: no wrapper, no styles.
    expect(container.innerHTML).toBe(`<p>${ALICE}</p>`);
    expect(document.querySelectorAll("style")).toHaveLength(0);
  });
});

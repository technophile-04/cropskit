// @vitest-environment jsdom
import { wallet } from "@cropskit/core";
import { useWallets } from "@cropskit/react";
import { mockWallet } from "@cropskit/testing";
import { act, renderHook } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { injected } from "wagmi";
import { connect } from "wagmi/actions";
import { type App, browser, find, Providers } from "./app.tsx";

const extensions: (() => void)[] = [];
/** Installs a browser extension for the length of one test. */
function install(rdns: string) {
  const extension = mockWallet({ rdns, name: rdns });
  extensions.push(extension.announce());
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const uninstall of extensions.splice(0)) uninstall();
});

const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

async function picker(config: App) {
  const hook = renderHook(() => useWallets(), {
    wrapper: (props) => <Providers config={config} {...props} />,
  });
  await settle();
  return { ...hook, ids: () => hook.result.current.map(({ connector }) => connector.id) };
}

describe("useWallets", () => {
  test("lists installed wallets first, and marks the one used last", async () => {
    install("org.example.one");
    install("org.example.two");
    const { load } = browser();
    const before = load([mockWallet({ id: "phone" })]);
    const { ids, result, unmount } = await picker(before);
    expect(ids()).toEqual(["org.example.one", "org.example.two", "phone"]);
    expect(result.current.some(({ isRecent }) => isRecent)).toBe(false);

    await act(() => connect(before, { connector: find(before, "org.example.two") }));
    await settle();
    expect(ids()).toEqual(["org.example.two", "org.example.one", "phone"]);
    unmount();

    const afterReload = await picker(load([mockWallet({ id: "phone" })]));
    expect(afterReload.ids()).toEqual(["org.example.two", "org.example.one", "phone"]);
    expect(afterReload.result.current.map(({ isRecent }) => isRecent)).toEqual([
      true,
      false,
      false,
    ]);
  });

  test("hands each wallet's metadata to the picker, and leaves out unlisted ones", async () => {
    install("org.example.one");
    const social = wallet(mockWallet({ id: "social" }), { group: "social", presents: "external" });
    const hidden = wallet(mockWallet({ id: "hidden" }), { listed: false });
    const { result } = await picker(browser().load([social, hidden]));
    expect(result.current.map(({ meta }) => meta)).toEqual([
      { group: "installed", presents: "inline", listed: true },
      { group: "social", presents: "external", listed: true },
    ]);
  });

  test("shows one row for a wallet the app configured and the browser announced", async () => {
    install("org.example.one");
    const configured = mockWallet({ id: "sdk", rdns: "org.example.one" });
    const { ids } = await picker(browser().load([configured]));
    expect(ids()).toEqual(["sdk"]);
  });

  test("adds an extension that announces itself late", async () => {
    const { ids } = await picker(browser().load([mockWallet({ id: "phone" })]));
    setTimeout(() => install("org.example.slow"), 500);
    await settle(499);
    expect(ids()).toEqual(["phone"]);
    await settle(1);
    expect(ids()).toEqual(["org.example.slow", "phone"]);
  });

  test("returns the same list until something in it changes", async () => {
    const config = browser().load([mockWallet()]);
    const { result, rerender } = await picker(config);
    const before = result.current;
    rerender();
    act(() => config.setState((state) => ({ ...state, chainId: 11_155_111 })));
    expect(result.current).toBe(before);
  });
});

describe("the legacy injected() row", () => {
  test("is left out when the browser has no wallet at all", async () => {
    const { ids } = await picker(browser().load([injected(), mockWallet({ id: "phone" })]));
    expect(ids()).toEqual(["phone"]);
  });

  test("is offered when only window.ethereum is there", async () => {
    vi.stubGlobal("ethereum", mockWallet().provider);
    const { ids } = await picker(browser().load([injected(), mockWallet({ id: "phone" })]));
    expect(ids()).toEqual(["injected", "phone"]);
  });

  test("appears when a slow wallet injects itself after the page loaded", async () => {
    const { ids } = await picker(browser().load([injected()]));
    vi.stubGlobal("ethereum", mockWallet().provider);
    act(() => void window.dispatchEvent(new Event("ethereum#initialized")));
    expect(ids()).toEqual(["injected"]);
  });

  test("gives way to wallets that announce themselves", async () => {
    install("org.example.one");
    vi.stubGlobal("ethereum", mockWallet().provider);
    const { ids } = await picker(browser().load([injected()]));
    expect(ids()).toEqual(["org.example.one"]);
  });
});

const Picker = () =>
  useWallets()
    .map(({ connector }) => connector.name)
    .join(", ");
const createApp = () => (
  <Providers
    config={browser().load([
      injected(),
      mockWallet({ id: "phone", name: "Phone" }),
      mockWallet({ id: "sdk", name: "SDK", rdns: "org.example.one" }),
    ])}
  >
    <Picker />
  </Providers>
);

test("hydrates from the server's list, then adds what this browser has", async () => {
  vi.useRealTimers();
  const complaints: unknown[] = [];
  vi.spyOn(console, "error").mockImplementation((message: unknown) => {
    // One process is both server and browser here, which React notices.
    if (!String(message).startsWith("Detected multiple renderers")) complaints.push(message);
  });
  vi.stubGlobal("window", undefined);
  const html = renderToString(createApp());
  vi.unstubAllGlobals();
  expect(html).toBe("Phone, SDK");

  // The extension is there before hydration starts, and `injected()` would work too.
  install("org.example.one");
  vi.stubGlobal("ethereum", mockWallet().provider);
  const container = document.createElement("div");
  container.innerHTML = html;
  const root = await act(async () =>
    hydrateRoot(container, createApp(), { onRecoverableError: (error) => complaints.push(error) }),
  );
  await expect.poll(() => container.textContent).toBe("SDK, Phone");
  expect(complaints).toEqual([]);
  act(() => root.unmount());
});

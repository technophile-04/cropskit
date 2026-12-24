// @vitest-environment jsdom
import { useDisconnectWallet, useWallet } from "@cropskit/react";
import { mockWallet } from "@cropskit/testing";
import { act, renderHook } from "@testing-library/react";
import { expect, test } from "vite-plus/test";
import type { CreateConnectorFn } from "wagmi";
import { connect } from "wagmi/actions";
import { type App, browser, find, Providers } from "./app.tsx";

function open(config: App) {
  const { result } = renderHook(
    () => ({ wallet: useWallet(), disconnect: useDisconnectWallet() }),
    {
      wrapper: ({ children }) => <Providers config={config}>{children}</Providers>,
    },
  );
  return result;
}

test("one call ends every connection, and a reload stays disconnected", async () => {
  const wallets = ["a", "b", "c"].map((id) => mockWallet({ id }));
  const { load } = browser();
  const config = load(wallets);
  const page = open(config);
  for (const id of ["a", "b", "c"])
    await act(() => connect(config, { connector: find(config, id) }));
  expect(config.state.connections.size).toBe(3);

  const { failures } = await act(() => page.current.disconnect());
  expect(failures).toEqual([]);
  expect(config.state.connections.size).toBe(0);
  expect(page.current.wallet).toEqual({ status: "disconnected" });

  const reloaded = open(load(wallets));
  await expect.poll(() => reloaded.current.wallet).toEqual({ status: "disconnected" });
});

test("a wallet that fails to log out is reported, and does not come back on a reload", async () => {
  const wallet = mockWallet();
  const stubborn: CreateConnectorFn = (setup) =>
    Object.assign(wallet(setup), { disconnect: () => Promise.reject(new Error("No.")) });
  const { load } = browser();
  const config = load([stubborn]);
  const page = open(config);
  await act(() => connect(config, { connector: find(config, "mock") }));

  const { failures } = await act(() => page.current.disconnect());
  expect(failures).toMatchObject([{ error: { code: "E_DISCONNECT_FAILED" } }]);
  expect(page.current.wallet).toEqual({ status: "disconnected" });

  const reloaded = open(load([stubborn]));
  await expect.poll(() => reloaded.current.wallet).toEqual({ status: "disconnected" });
});

test("the function stays the same between renders", () => {
  const config = browser().load([]);
  const { result, rerender } = renderHook(() => useDisconnectWallet(), {
    wrapper: ({ children }) => <Providers config={config}>{children}</Providers>,
  });
  const before = result.current;
  rerender();
  expect(result.current).toBe(before);
});

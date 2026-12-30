// @vitest-environment jsdom
import { wallet } from "@cropskit/core";
import { pairingConnector } from "@cropskit/core/pairing";
import {
  type ConnectDialogOptions,
  type MobileWallet,
  useConnectDialog,
  useDisconnectWallet,
} from "@cropskit/react";
import { lockedWallet, mockWallet, rejectingWallet } from "@cropskit/testing";
import { act, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import type { CreateConnectorFn } from "wagmi";
import { type App, browser, find, Providers } from "./app.tsx";

const NOW = new Date("2027-01-01T00:00:00Z");
beforeEach(() => void vi.useFakeTimers({ now: NOW }));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

async function start(
  connectors: CreateConnectorFn[],
  mobileWallets?: readonly MobileWallet[],
  options?: ConnectDialogOptions,
) {
  const config = browser().load(connectors);
  const { result, rerender, unmount } = renderHook(
    (props) => ({
      ...useConnectDialog({ ...options, ...props }),
      disconnect: useDisconnectWallet(),
    }),
    {
      initialProps: { mobileWallets },
      wrapper: ({ children }) => (
        <StrictMode>
          <Providers config={config}>{children}</Providers>
        </StrictMode>
      ),
    },
  );
  await wait();
  return {
    config,
    unmount,
    offer: (apps: readonly MobileWallet[]) => rerender({ mobileWallets: apps }),
    dialog: () => result.current,
    view: () => result.current.view,
    act: (run: (dialog: typeof result.current) => unknown) => act(() => void run(result.current)),
    open: () => act(() => result.current.setOpen(true)),
    choose: (id: string) => act(() => result.current.choose(find(config, id))),
  };
}

const connectedIds = ({ state }: App) =>
  [...state.connections.values()].map(({ connector }) => connector.id);

/** A phone on a relay that hands out numbered codes, each good for a minute. */
function phone() {
  const pairings: { signal: AbortSignal; approve: () => void; fail: (error: Error) => void }[] = [];
  const { provider } = mockWallet({ isAuthorized: true });
  const connector = pairingConnector({
    name: "Phone",
    transport: {
      id: "phone",
      connect: ({ onUri, signal }) =>
        new Promise((resolve, reject) => {
          pairings.push({ signal, approve: () => resolve(provider), fail: reject });
          onUri(uri(pairings.length));
        }),
    },
  });
  return { connector, pairings, active: () => pairings.filter(({ signal }) => !signal.aborted) };
}
const expiry = NOW.getTime() / 1_000 + 60;
const uri = (number: number) => `wc:${number}@2?expiryTimestamp=${expiry}&symKey=abc`;

const pocket: MobileWallet = {
  id: "pocket",
  name: "Pocket",
  link: "https://pocket.example/wc",
  appStoreId: "42",
};
/** One that also has an app for computers. */
const desk: MobileWallet = {
  id: "desk",
  name: "Desk",
  link: "https://desk.example/wc",
  desktopLink: "desk://wc",
};
const onPlatform = (userAgent: string) =>
  void vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
const onPhone = () => onPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)");
const setVisibility = (state: DocumentVisibilityState) => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
};

/** A wallet with its own UI, which ends in this error after a while. */
const vendor = (failOnConnect?: Error) =>
  wallet(mockWallet({ connectDelayMs: 100, ...(failOnConnect && { failOnConnect }) }), {
    presents: "external",
  });

describe("choosing a wallet", () => {
  test("offers wallets by group: installed, unnamed, then the rest in a fixed order", async () => {
    const { connector } = phone();
    const app = await start([
      wallet(mockWallet({ id: "local" }), { group: "dev" }),
      wallet(mockWallet({ id: "acme" }), { group: "Acme staff" }),
      wallet(mockWallet({ id: "passkey" }), { group: "social" }),
      connector,
      mockWallet({ id: "plain" }),
      wallet(mockWallet({ id: "extension" }), { group: "installed" }),
    ]);
    expect(app.dialog().isOpen).toBe(false);
    app.open();
    expect(app.dialog().isOpen).toBe(true);
    const view = app.view();
    expect(view.name === "picker" && view.groups).toMatchObject([
      { group: "installed", wallets: [{ connector: { id: "extension" } }] },
      { group: "other", wallets: [{ connector: { id: "plain" } }] },
      { group: "mobile", wallets: [{ connector: { id: "phone" } }] },
      { group: "social", wallets: [{ connector: { id: "passkey" } }] },
      { group: "Acme staff", wallets: [{ connector: { id: "acme" } }] },
      { group: "dev", wallets: [{ connector: { id: "local" } }] },
    ]);
  });

  test("says so when there is no way to connect", async () => {
    const app = await start([]);
    app.open();
    expect(app.view()).toEqual({ name: "empty" });
  });

  test("says that it worked, then closes by itself and stays closed after a disconnect", async () => {
    const app = await start([mockWallet({ connectDelayMs: 100 })]);
    app.open();
    app.choose("mock");
    expect(app.view()).toMatchObject({
      name: "pending",
      connector: { id: "mock" },
      delayed: false,
    });
    await wait(100);
    expect(connectedIds(app.config)).toEqual(["mock"]);
    const success = { name: "connected", from: { name: "pending", connector: { id: "mock" } } };
    expect(app.dialog().isOpen).toBe(true);
    expect(app.view()).toMatchObject(success);
    await wait(700);
    expect(app.view()).toMatchObject(success);
    await wait(50);
    expect(app.dialog().isOpen).toBe(false);
    expect(app.view()).toMatchObject(success);

    app.act((dialog) => dialog.disconnect());
    await wait();
    expect(app.dialog().isOpen).toBe(false);
    app.open();
    expect(app.view()).toMatchObject({ name: "picker" });
  });

  test("opens by itself for a wallet that the app lets the user choose elsewhere", async () => {
    const app = await start([mockWallet({ connectDelayMs: 100 })]);
    app.choose("mock");
    expect(app.dialog().isOpen).toBe(true);
    expect(app.view()).toMatchObject({ name: "pending", connector: { id: "mock" } });
    await wait(100);
    expect(connectedIds(app.config)).toEqual(["mock"]);
    expect(app.view()).toMatchObject({ name: "connected" });
  });

  test("explains a failure, tries again, and goes back to the other wallets", async () => {
    const app = await start([rejectingWallet(), lockedWallet()]);
    app.open();
    app.choose("rejecting");
    await wait();
    expect(app.view()).toMatchObject({ name: "error", error: { code: "E_USER_REJECTED" } });
    app.act((dialog) => dialog.retry());
    expect(app.view()).toMatchObject({ name: "pending", connector: { id: "rejecting" } });
    await wait();
    app.act((dialog) => dialog.back());
    expect(app.view()).toMatchObject({ name: "picker" });

    app.choose("locked");
    await wait(4_000);
    expect(app.view()).toMatchObject({ name: "pending", delayed: true });
  });

  test("does not hold up a user who disconnects right away", async () => {
    const app = await start([mockWallet()]);
    app.open();
    app.choose("mock");
    await wait();
    expect(app.view()).toMatchObject({ name: "connected" });
    app.act((dialog) => dialog.disconnect());
    await wait();
    expect(app.dialog().isOpen).toBe(false);
  });

  test("shows the next wallet at once to a user who swaps right away", async () => {
    const app = await start([mockWallet(), lockedWallet()]);
    app.open();
    app.choose("mock");
    await wait();
    expect(app.view()).toMatchObject({ name: "connected" });
    app.act((dialog) => dialog.disconnect());
    await wait();
    app.choose("locked");
    expect(app.view()).toMatchObject({ name: "pending", connector: { id: "locked" } });
  });

  test("steps aside while a wallet shows its own UI, and never comes back once connected", async () => {
    const app = await start([vendor()]);
    app.open();
    app.choose("mock");
    expect(app.dialog().isOpen).toBe(false);
    await wait(100);
    expect(connectedIds(app.config)).toEqual(["mock"]);
    expect(app.dialog().isOpen).toBe(false);
  });

  test("returns to the picker when the user closes a wallet's own UI", async () => {
    const app = await start([vendor(Object.assign(new Error("Closed"), { code: 4001 }))]);
    app.open();
    app.choose("mock");
    await wait(100);
    expect(app.dialog().isOpen).toBe(true);
    expect(app.view()).toMatchObject({ name: "picker" });
    app.choose("mock");
    expect(app.dialog().isOpen).toBe(false);
  });

  test("has the links ready again after that, on a phone", async () => {
    onPhone();
    const { connector, active } = phone();
    const closed = Object.assign(new Error("Closed"), { code: 4001 });
    const app = await start([vendor(closed), connector], [pocket]);
    app.open();
    app.choose("mock");
    await wait(100);
    expect(active()).toHaveLength(1);
    expect(app.view()).toMatchObject({
      name: "picker",
      linksStatus: "ready",
      links: [{ href: expect.stringContaining("https://pocket.example/wc?uri=") }],
    });
  });

  test("explains any other failure of a wallet with its own UI", async () => {
    const app = await start([vendor(Object.assign(new Error("Gone"), { code: 4900 }))]);
    app.open();
    app.choose("mock");
    await wait(100);
    expect(app.dialog().isOpen).toBe(true);
    expect(app.view()).toMatchObject({ name: "error", error: { code: "E_PROVIDER_UNAVAILABLE" } });
  });

  test("stays closed when a wallet's own UI is left alone", async () => {
    const app = await start([wallet(lockedWallet(), { presents: "external" })]);
    app.open();
    app.choose("locked");
    await wait(5 * 60_000);
    expect(app.dialog().isOpen).toBe(false);
    app.open();
    expect(app.view()).toMatchObject({ name: "picker" });
  });

  test("can be opened again while a wallet's own UI hangs", async () => {
    const app = await start([wallet(lockedWallet(), { presents: "external" })]);
    app.open();
    app.choose("locked");
    app.open();
    expect(app.dialog().isOpen).toBe(true);
    expect(app.view()).toMatchObject({ name: "picker" });
  });
});

describe("onError", () => {
  test("hears why a wallet did not connect, also when the dialog has nothing to explain", async () => {
    const onError = vi.fn();
    const closed = Object.assign(new Error("Closed"), { code: 4001 });
    const app = await start([rejectingWallet(), vendor(closed)], [], { onError });
    app.open();
    for (const id of ["rejecting", "mock"]) {
      app.choose(id);
      await wait(100);
    }
    expect(app.view()).toMatchObject({ name: "picker" });
    expect(onError.mock.calls).toEqual([
      [expect.objectContaining({ code: "E_USER_REJECTED" })],
      [expect.objectContaining({ code: "E_USER_REJECTED" })],
    ]);
  });

  test.each<[string, (app: Awaited<ReturnType<typeof start>>) => void]>([
    ["closes the dialog", (app) => app.act((dialog) => dialog.setOpen(false))],
    ["goes back", (app) => app.act((dialog) => dialog.back())],
    ["leaves the page", (app) => app.unmount()],
  ])("hears nothing of a code that is withdrawn because the user %s", async (_, leave) => {
    const onError = vi.fn();
    const { connector, pairings } = phone();
    const app = await start([connector], [], { onError });
    app.open();
    app.choose("phone");
    leave(app);
    pairings[0]?.fail(new Error("Withdrawn"));
    await wait(5 * 60_000);
    expect(onError).not.toHaveBeenCalled();
  });
});

describe("pairing with a phone", () => {
  test("shows the code and when it expires, and keeps the session that comes of it", async () => {
    const { connector, pairings } = phone();
    const app = await start([connector]);
    app.open();
    expect(pairings).toHaveLength(0);
    app.choose("phone");
    expect(app.view()).toMatchObject({ name: "qr", uri: uri(1), expiresAt: expiry * 1_000 });
    pairings[0]?.approve();
    await wait();
    expect(connectedIds(app.config)).toEqual(["phone"]);
    expect(await find(app.config, "phone").isAuthorized()).toBe(true);
  });

  test.each<[string, (app: Awaited<ReturnType<typeof start>>) => void]>([
    ["closes the dialog", (app) => app.act((dialog) => dialog.setOpen(false))],
    ["goes back", (app) => app.act((dialog) => dialog.back())],
    ["chooses another wallet", (app) => app.choose("locked")],
    ["leaves the page that shows it", (app) => app.unmount()],
  ])("makes the code useless when the user %s", async (_, leave) => {
    const { connector, active } = phone();
    const app = await start([connector, lockedWallet()]);
    app.open();
    app.choose("phone");
    expect(active()).toHaveLength(1);
    leave(app);
    await wait();
    expect(active()).toHaveLength(0);
  });

  test("keeps the code on screen while the dialog closes, and has a new one next time", async () => {
    const { connector } = phone();
    const app = await start([connector]);
    app.open();
    app.choose("phone");
    app.act((dialog) => dialog.setOpen(false));
    await wait();
    expect(app.view()).toMatchObject({ name: "qr", uri: uri(1) });
    app.open();
    app.choose("phone");
    expect(app.view()).toMatchObject({ name: "qr", uri: uri(2) });
  });

  test("withdraws a code when it expires, even if the relay says nothing", async () => {
    const { connector } = phone();
    const app = await start([connector]);
    app.open();
    app.choose("phone");
    await wait(59_000);
    expect(app.view()).toMatchObject({ name: "qr" });
    await wait(1_000);
    expect(app.view()).toMatchObject({ name: "expired", connector: { id: "phone" } });
  });

  test("replaces a code that the relay let expire", async () => {
    const { connector, pairings } = phone();
    const app = await start([connector]);
    app.open();
    app.choose("phone");
    pairings[0]?.fail(Object.assign(new Error("Expired"), { name: "TimeoutError" }));
    await wait();
    expect(app.view()).toMatchObject({ name: "expired" });
    app.act((dialog) => dialog.retry());
    expect(app.view()).toMatchObject({ name: "qr", uri: uri(2) });
  });
});

describe("two dialogs in one app", () => {
  test("have one phone between them: the last one that asks gets the code, and keeps it", async () => {
    const { connector, active } = phone();
    const config = browser().load([connector]);
    const onError = vi.fn();
    const { result } = renderHook(
      () => ({ page: useConnectDialog({ onError }), header: useConnectDialog({ onError }) }),
      {
        wrapper: ({ children }) => <Providers config={config}>{children}</Providers>,
      },
    );
    await wait();
    act(() => result.current.page.choose(find(config, "phone")));
    expect(result.current.page.view).toMatchObject({ name: "qr", uri: uri(1) });
    act(() => result.current.header.choose(find(config, "phone")));
    await wait();
    expect(result.current.header.view).toMatchObject({ name: "qr", uri: uri(2) });
    expect(active()).toHaveLength(1);
    // The first one made way, which is no failure.
    expect(result.current.page.view).toMatchObject({ error: { code: "E_PAIRING_CANCELLED" } });
    expect(onError).not.toHaveBeenCalled();
    // Leaving the first one does not call off the code of the other.
    act(() => result.current.page.setOpen(false));
    await wait();
    expect(result.current.header.view).toMatchObject({ name: "qr", uri: uri(2) });
    active()[0]?.approve();
    await wait();
    expect(connectedIds(config)).toEqual(["phone"]);
  });
});

describe("wallet apps on a computer", () => {
  beforeEach(() => onPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"));
  const idle = {
    name: "picker",
    links: [{ wallet: { id: "desk" }, href: undefined }],
    linksStatus: "idle",
  };

  test("contact no relay when the dialog opens, however often it does", async () => {
    const { connector, pairings } = phone();
    const app = await start([connector], [desk, pocket]);
    app.open();
    expect(app.view()).toMatchObject(idle);
    app.act((dialog) => dialog.setOpen(false));
    app.open();
    await wait();
    expect(app.view()).toMatchObject(idle);
    expect(pairings).toHaveLength(0);
  });

  test("contact no relay on the way back from another wallet", async () => {
    const { connector, pairings } = phone();
    const closed = Object.assign(new Error("Closed"), { code: 4001 });
    const app = await start([connector, lockedWallet(), vendor(closed)], [desk]);
    // Chosen outside of the dialog, which this opens.
    app.choose("locked");
    app.act((dialog) => dialog.back());
    expect(app.view()).toMatchObject(idle);
    app.choose("mock");
    await wait(100);
    expect(app.view()).toMatchObject(idle);
    expect(pairings).toHaveLength(0);
  });

  test("get their links once the user asks for them, and not again after closing", async () => {
    const { connector, pairings, active } = phone();
    const app = await start([connector, lockedWallet()], [desk]);
    app.open();
    app.act((dialog) => dialog.prepareLinks());
    const ready = {
      name: "picker",
      linksStatus: "ready",
      links: [{ href: `desk://wc?uri=${encodeURIComponent(uri(1))}` }],
    };
    expect(app.view()).toMatchObject(ready);
    // They are there already, so this keeps the code that the user may be about to follow.
    app.act((dialog) => dialog.prepareLinks());
    expect(app.view()).toMatchObject(ready);
    app.act((dialog) => dialog.setOpen(false));
    await wait();
    expect(active()).toHaveLength(0);
    app.choose("locked");
    app.act((dialog) => dialog.back());
    expect(app.view()).toMatchObject(idle);
    expect(pairings).toHaveLength(1);
  });

  test("get their links from opening the dialog twice too, as apps did before", async () => {
    const { connector, pairings } = phone();
    const app = await start([connector], [desk]);
    app.open();
    app.open();
    expect(app.view()).toMatchObject({ name: "picker", linksStatus: "ready" });
    expect(pairings).toHaveLength(1);
  });

  test("get no links while the picker is not on screen", async () => {
    const { connector, pairings } = phone();
    const app = await start([connector, lockedWallet()], [desk]);
    app.act((dialog) => dialog.prepareLinks());
    expect(app.dialog().isOpen).toBe(false);
    app.choose("locked");
    app.act((dialog) => dialog.prepareLinks());
    expect(app.view()).toMatchObject({ name: "pending", connector: { id: "locked" } });
    app.act((dialog) => dialog.back());
    expect(app.view()).toMatchObject(idle);
    expect(pairings).toHaveLength(0);
  });

  type Dialog = ReturnType<typeof useConnectDialog>;
  const moves: [string, (dialog: Dialog, app: Awaited<ReturnType<typeof start>>) => void][] = [
    ["chose another wallet", (dialog, app) => dialog.choose(find(app.config, "locked"))],
    ["closed the dialog", (dialog) => dialog.setOpen(false)],
    ["left the page", (_, app) => app.unmount()],
  ];
  test.each(moves)("get no links from an old render once the user %s", async (_, move) => {
    const { connector, pairings } = phone();
    const app = await start([connector, lockedWallet()], [desk]);
    app.open();
    const before = app.dialog();
    app.act(() => move(before, app));
    const { view, isOpen } = app.dialog();
    app.act(() => before.prepareLinks());
    expect(app.dialog()).toMatchObject({ isOpen, view });
    expect(pairings).toHaveLength(0);
  });

  test.each(moves.slice(0, 2))(
    "get no links in the same moment that the user %s",
    async (_, move) => {
      const { connector, pairings } = phone();
      const app = await start([connector, lockedWallet()], [desk]);
      app.open();
      app.act((dialog) => {
        move(dialog, app);
        dialog.prepareLinks();
      });
      expect(pairings).toHaveLength(0);
    },
  );

  test("are still there to ask for in a picker that closed and opened again at once", async () => {
    const { connector, pairings } = phone();
    const app = await start([connector], [desk]);
    app.act((dialog) => dialog.browse());
    app.act((dialog) => {
      dialog.setOpen(false);
      dialog.browse();
    });
    expect(app.view()).toMatchObject(idle);
    app.act((dialog) => dialog.prepareLinks());
    expect(app.view()).toMatchObject({ name: "picker", linksStatus: "ready" });
    expect(pairings).toHaveLength(1);
  });

  test("get one code when they are asked for twice at once", async () => {
    const { connector, pairings } = phone();
    const app = await start([connector], [desk]);
    app.open();
    app.act((dialog) => {
      dialog.prepareLinks();
      dialog.prepareLinks();
    });
    expect(app.view()).toMatchObject({ name: "picker", linksStatus: "ready" });
    expect(pairings).toHaveLength(1);
  });

  test("wait for the user again if there were none when they were asked for", async () => {
    const { connector, pairings } = phone();
    const app = await start([connector], [pocket]);
    app.open();
    app.act((dialog) => dialog.prepareLinks());
    expect(app.view()).toMatchObject({ linksStatus: "idle", links: [] });
    app.offer([desk]);
    expect(app.view()).toMatchObject(idle);
    app.act((dialog) => dialog.prepareLinks());
    expect(app.view()).toMatchObject({ name: "picker", linksStatus: "ready" });
    expect(pairings).toHaveLength(1);
  });

  test("leave the QR code one click away", async () => {
    const { connector, pairings } = phone();
    const app = await start([connector], [desk]);
    app.open();
    app.choose("phone");
    expect(app.view()).toMatchObject({ name: "qr", uri: uri(1) });
    expect(pairings).toHaveLength(1);
  });
});

describe("opening a wallet on the same phone", () => {
  test("has the link ready before the user taps it", async () => {
    onPhone();
    const { connector, pairings } = phone();
    const app = await start([connector], [pocket]);
    expect(pairings).toHaveLength(0);
    app.open();
    expect(app.view()).toMatchObject({
      name: "picker",
      links: [
        {
          wallet: { id: "pocket" },
          href: `https://pocket.example/wc?uri=${encodeURIComponent(uri(1))}`,
          installUrl: "https://apps.apple.com/app/id42",
        },
      ],
    });
  });

  test("offers only links that work on this device, and starts nothing without one", async () => {
    onPlatform("Mozilla/5.0 (X11; Linux x86_64)");
    const { connector, pairings } = phone();
    const app = await start([connector], [pocket]);
    app.open();
    expect(app.view()).toMatchObject({ name: "picker", links: [] });
    expect(pairings).toHaveLength(0);
  });

  test("shows the code that the links already use", async () => {
    onPhone();
    const { connector, pairings } = phone();
    const app = await start([connector], [pocket]);
    app.open();
    app.choose("phone");
    expect(app.view()).toMatchObject({ name: "qr", uri: uri(1) });
    expect(pairings).toHaveLength(1);
  });

  test("asks no relay for a picker that is there by itself, until the user wants the links", async () => {
    onPhone();
    const { connector, pairings, active } = phone();
    const app = await start([connector, lockedWallet()], [pocket]);
    app.act((dialog) => dialog.browse());
    const idle = {
      name: "picker",
      links: [{ wallet: { id: "pocket" }, href: undefined }],
      linksStatus: "idle",
    };
    expect(app.dialog().isOpen).toBe(true);
    expect(app.view()).toMatchObject(idle);
    // Another wallet is no reason to ask the relay either.
    app.choose("locked");
    app.act((dialog) => dialog.back());
    expect(app.view()).toMatchObject(idle);
    app.choose("phone");
    expect(app.view()).toMatchObject({ name: "qr", uri: uri(1) });
    app.act((dialog) => dialog.back());
    await wait();
    expect(app.view()).toMatchObject(idle);
    expect(pairings).toHaveLength(1);
    expect(active()).toHaveLength(0);

    app.act((dialog) => dialog.prepareLinks());
    expect(app.view()).toMatchObject({ name: "picker", linksStatus: "ready" });
    expect(pairings).toHaveLength(2);
  });

  test("offers other ways when the wallet did not open within two seconds", async () => {
    onPhone();
    const { connector } = phone();
    const app = await start([connector], [pocket]);
    app.open();
    app.act((dialog) => dialog.follow("pocket"));
    expect(app.view()).toMatchObject({ name: "handoff", link: { wallet: { id: "pocket" } } });
    await wait(1_999);
    expect(app.view()).toMatchObject({ name: "handoff" });
    await wait(1);
    expect(app.view()).toMatchObject({ name: "fallback", link: { wallet: { id: "pocket" } } });
    app.act((dialog) => dialog.showCode());
    expect(app.view()).toMatchObject({ name: "qr", uri: uri(1) });
  });

  test("does not count the time the user spends in the wallet", async () => {
    onPhone();
    const { connector } = phone();
    const app = await start([connector], [pocket]);
    app.open();
    app.act((dialog) => dialog.follow("pocket"));
    await wait(500);
    setVisibility("hidden");
    await wait(30_000);
    expect(app.view()).toMatchObject({ name: "handoff" });
    setVisibility("visible");
    await wait(2_000);
    expect(app.view()).toMatchObject({ name: "fallback" });
  });

  test("leaves the other wallets usable when the links cannot be prepared", async () => {
    onPhone();
    const { connector, pairings } = phone();
    const app = await start([connector, mockWallet()], [pocket]);
    app.open();
    pairings[0]?.fail(new Error("No relay"));
    await wait();
    expect(app.view()).toMatchObject({ name: "picker", linksStatus: "failed" });
    app.act((dialog) => dialog.retry());
    expect(app.view()).toMatchObject({ name: "picker", linksStatus: "ready" });
    app.choose("mock");
    await wait();
    expect(connectedIds(app.config)).toEqual(["mock"]);
  });
});

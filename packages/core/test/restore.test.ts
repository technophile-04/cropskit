import {
  connect,
  type Connector,
  type CreateConnectorFn,
  createConfig,
  createStorage,
  hydrate,
  injected,
  reconnect,
} from "@wagmi/core";
import { type CoreEnv, disconnectWallet, projectWalletState, restoreSession } from "@cropskit/core";
import {
  delayedDiscoveryWallet,
  hungAuthorizedWallet,
  lockedWallet,
  mockWallet,
} from "@cropskit/testing";
import { http } from "viem";
import { mainnet } from "viem/chains";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

const ALICE = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const BOB = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A browser profile: what survives a reload. The wallets passed to `load` keep their own state. */
function browser() {
  const items = new Map<string, string>();
  let writes = 0;
  let slowWrite: Promise<unknown> | undefined;
  const load = (connectors: CreateConnectorFn[], options: { ssr?: boolean } = {}) =>
    createConfig({
      chains: [mainnet],
      transports: { [mainnet.id]: http() },
      connectors,
      ...options,
      storage: createStorage({
        storage: {
          getItem: (key) => items.get(key),
          async setItem(key, value) {
            writes += 1;
            const delay = key.endsWith(".recentConnectorId") ? slowWrite : undefined;
            slowWrite = delay ? undefined : slowWrite;
            if (delay) await delay;
            items.set(key, value);
          },
          removeItem(key) {
            writes += 1;
            items.delete(key);
          },
        },
      }),
    });
  return {
    load,
    writes: () => writes,
    /** Has the next note of the last-used wallet reach storage only once `delay` is over. */
    slowDown: (delay: Promise<unknown>) => void (slowWrite = delay),
  };
}
type App = ReturnType<ReturnType<typeof browser>["load"]>;

function find(config: App, id: string): Connector {
  const connector = config.connectors.find((candidate) => candidate.id === id);
  if (!connector) throw new Error(`The app has no connector "${id}"`);
  return connector;
}
const use = (config: App, id: string) => connect(config, { connector: find(config, id) });
const connectedIds = (config: App) =>
  [...config.state.connections.values()].map(({ connector }) => connector.id);

/** A reload after the user last connected `recent`, with every given wallet still authorized. */
async function reloadAfterUsing(recent: string, wallets: CreateConnectorFn[]): Promise<App> {
  const { load } = browser();
  const before = load(wallets);
  await use(before, recent);
  return load(wallets);
}

/** Replaces connector methods, to script failures that sit above the wallet's provider. */
const patched =
  (connectorFn: CreateConnectorFn, patch: Partial<Connector>): CreateConnectorFn =>
  (config) =>
    Object.assign(connectorFn(config), patch);

const never = () => new Promise<never>(() => {});

function deferred<T>() {
  let resolve: (value: T) => void = never;
  const promise = new Promise<T>((settle) => void (resolve = settle));
  return { promise, resolve: (value: T) => resolve(value) };
}

const three = () => ["a", "b", "c"].map((id) => mockWallet({ id, isAuthorized: true }));

/** A page still waiting to hear from the last-used wallet, "slow". */
async function restoringSlowWallet() {
  const slow = mockWallet({ id: "slow" });
  const { load } = browser();
  await use(load([slow]), "slow");
  const authorization = deferred<boolean>();
  const wallets = [
    patched(slow, { isAuthorized: () => authorization.promise }),
    mockWallet({ id: "quick" }),
    mockWallet({ id: "failing", failOnConnect: new Error("No.") }),
  ];
  const config = load(wallets);
  const restoring = restoreSession(config);
  await expect.poll(() => config.state.status).toBe("reconnecting");
  const settle = async () => {
    authorization.resolve(true);
    return restoring;
  };
  return { config, slow, settle, reload: () => load([slow]) };
}

describe("restoring a session", () => {
  test("brings back only the last-used wallet when three are authorized", async () => {
    const config = await reloadAfterUsing("b", three());

    const { restored, failures } = await restoreSession(config);

    expect(restored.map(({ id }) => id)).toEqual(["b"]);
    expect(failures).toEqual([]);
    expect(connectedIds(config)).toEqual(["b"]);
    expect(projectWalletState(config)).toMatchObject({ status: "connected" });
  });

  test("brings back every authorized wallet with multiConnection, last-used one as current", async () => {
    const config = await reloadAfterUsing("b", [
      ...three(),
      mockWallet({ id: "stranger" }),
      hungAuthorizedWallet(),
    ]);

    const restoring = restoreSession(config, { multiConnection: true, deadlineMs: 1_000 });
    await vi.advanceTimersByTimeAsync(1_000);
    const { failures } = await restoring;

    expect(connectedIds(config)).toEqual(["b", "a", "c"]);
    expect(projectWalletState(config)).toMatchObject({ connector: { id: "b" } });
    expect(failures.map(({ connector, error }) => [connector.id, error.code])).toEqual([
      ["hung", "E_RECONNECT_TIMEOUT"],
    ]);
  });

  test("counts injected() and the announced wallet behind it once with multiConnection", async () => {
    const extension = mockWallet({ rdns: "org.example.one", isAuthorized: true });
    vi.stubGlobal("window", Object.assign(new EventTarget(), { ethereum: extension.provider }));
    extension.announce();
    const { load } = browser();
    const before = load([injected()]);
    await use(before, "injected");
    await use(before, "org.example.one");

    const config = load([injected()]);
    await restoreSession(config, { multiConnection: true });

    expect(connectedIds(config)).toEqual(["org.example.one"]);
  });

  test("keeps following the restored wallet", async () => {
    const wallet = mockWallet({ accounts: [ALICE] });
    const config = await reloadAfterUsing("mock", [wallet]);
    await restoreSession(config);

    wallet.emitAccountsChanged([BOB]);
    expect(projectWalletState(config)).toMatchObject({ address: BOB });
    wallet.emitAccountsChanged([]);
    expect(projectWalletState(config)).toEqual({ status: "disconnected" });
  });

  test("waits for an extension that announces itself late", async () => {
    vi.stubGlobal("window", new EventTarget());
    const { load } = browser();
    const extension = mockWallet({ rdns: "org.cropskit.delayed" });
    const stop = extension.announce();
    await use(load([]), "org.cropskit.delayed");
    stop();

    delayedDiscoveryWallet({ announceAfterMs: 800, isAuthorized: true });
    const config = load([]);
    const restoring = restoreSession(config);
    await vi.advanceTimersByTimeAsync(799);
    expect(projectWalletState(config)).toEqual({ status: "loading" });
    await vi.advanceTimersByTimeAsync(1);
    await restoring;

    expect(connectedIds(config)).toEqual(["org.cropskit.delayed"]);
  });

  test("gives up on an extension that was uninstalled", async () => {
    vi.stubGlobal("window", new EventTarget());
    const { load } = browser();
    const stop = mockWallet({ rdns: "org.example.one" }).announce();
    await use(load([]), "org.example.one");
    stop();

    const config = load([]);
    const restoring = restoreSession(config, { deadlineMs: 1_000 });
    await vi.advanceTimersByTimeAsync(1_000);

    await expect(restoring).resolves.toEqual({ restored: [], failures: [] });
    expect(projectWalletState(config)).toEqual({ status: "disconnected" });
  });

  test("runs once when called twice, as React StrictMode does", async () => {
    let reopened = 0;
    const wallet = mockWallet();
    const counting: CreateConnectorFn = (setup) => {
      const connector = wallet(setup);
      const original = connector.connect.bind(connector);
      return Object.assign(connector, {
        connect(parameters: Parameters<typeof original>[0]) {
          if (parameters?.isReconnecting) reopened += 1;
          return original(parameters);
        },
      });
    };
    const config = await reloadAfterUsing("mock", [counting]);

    await Promise.all([restoreSession(config), restoreSession(config)]);
    await restoreSession(config);

    expect(reopened).toBe(1);
    expect(connectedIds(config)).toEqual(["mock"]);
  });

  test.each(["before", "after"])(
    "survives wagmi hydrating a server-rendered page %s it starts",
    async (order) => {
      const { load } = browser();
      const wallets = [mockWallet()];
      await use(load(wallets), "mock");

      const config = load(wallets, { ssr: true });
      const page = hydrate(config, { reconnectOnMount: false });
      const mounted = order === "before" ? page.onMount() : undefined;
      const restoring = restoreSession(config);
      await vi.advanceTimersByTimeAsync(10);
      await (mounted ?? page.onMount());
      await restoring;

      expect(projectWalletState(config)).toMatchObject({ status: "connected" });
    },
  );
});

test("is loading while it restores, even after wagmi dropped its stored connection", async () => {
  const slow = await restoringSlowWallet();
  slow.config.setState((state) => ({ ...state, connections: new Map() }));
  expect(projectWalletState(slow.config)).toEqual({ status: "loading" });
});

describe("wallets that will not cooperate", () => {
  test("a wallet that locks just before it is reopened counts as signed out", async () => {
    const wallet = mockWallet();
    const { load } = browser();
    await use(load([wallet]), "mock");
    const config = load([patched(wallet, { connect: async () => ({ accounts: [], chainId: 1 }) })]);

    await expect(restoreSession(config)).resolves.toEqual({ restored: [], failures: [] });
    expect(projectWalletState(config)).toEqual({ status: "disconnected" });
  });

  test("a hung wallet settles at the deadline and blocks nothing afterwards", async () => {
    const wallet = hungAuthorizedWallet();
    const config = await reloadAfterUsing("hung", [
      patched(wallet, { isAuthorized: never }),
      mockWallet({ isAuthorized: true }),
    ]);

    const restoring = restoreSession(config, { deadlineMs: 1_000 });
    await vi.advanceTimersByTimeAsync(999);
    expect(projectWalletState(config)).toEqual({ status: "loading" });
    await vi.advanceTimersByTimeAsync(1);

    const { restored, failures } = await restoring;
    expect(restored).toEqual([]);
    expect(failures).toMatchObject([
      { connector: { id: "hung" }, error: { code: "E_RECONNECT_TIMEOUT" } },
    ]);
    expect(projectWalletState(config)).toEqual({ status: "disconnected" });

    // wagmi's own lock is free, and so is ours.
    await reconnect(config, { connectors: [find(config, "mock")] });
    expect(connectedIds(config)).toEqual(["mock"]);
    await disconnectWallet(config);
    await use(config, "mock");
    expect(projectWalletState(config)).toMatchObject({ status: "connected" });
  });

  test("a wallet that hangs while reopening settles at the deadline too", async () => {
    const wallet = mockWallet();
    const { load } = browser();
    await use(load([wallet]), "mock");

    const config = load([patched(wallet, { connect: never })]);
    const restoring = restoreSession(config, { deadlineMs: 1_000 });
    await vi.advanceTimersByTimeAsync(1_000);

    expect((await restoring).failures).toMatchObject([{ error: { code: "E_RECONNECT_TIMEOUT" } }]);
    expect(projectWalletState(config)).toEqual({ status: "disconnected" });
  });

  test("has a deadline by default", async () => {
    const wallet = mockWallet();
    const { load } = browser();
    await use(load([wallet]), "mock");
    const config = load([patched(wallet, { isAuthorized: never })]);

    const restoring = restoreSession(config);
    await vi.advanceTimersByTimeAsync(10_000);
    expect((await restoring).failures).toHaveLength(1);
  });

  test("a wallet that answers after the deadline is not reopened", async () => {
    const wallet = mockWallet();
    const { load } = browser();
    await use(load([wallet]), "mock");
    const authorization = deferred<boolean>();
    const isAuthorized = () => authorization.promise;
    const reopen = vi.fn(never);
    const config = load([patched(wallet, { isAuthorized, connect: reopen })]);

    const restoring = restoreSession(config, { deadlineMs: 1_000 });
    await vi.advanceTimersByTimeAsync(1_000);
    await restoring;
    authorization.resolve(true);
    await vi.advanceTimersByTimeAsync(1_000);

    expect(reopen).not.toHaveBeenCalled();
    expect(projectWalletState(config)).toEqual({ status: "disconnected" });
  });

  test("a locked wallet stays disconnected without opening its UI", async () => {
    const { load } = browser();
    await use(load([mockWallet({ id: "locked" })]), "locked");

    const wallet = lockedWallet();
    const config = load([wallet]);
    await expect(restoreSession(config)).resolves.toEqual({ restored: [], failures: [] });

    expect(projectWalletState(config)).toEqual({ status: "disconnected" });
    expect(wallet.promptCount()).toBe(0);
  });

  test("a wallet that throws is reported with its own error as the cause", async () => {
    const crash = new Error("The extension crashed.");
    const wallet = mockWallet();
    const { load } = browser();
    await use(load([wallet]), "mock");
    const config = load([patched(wallet, { isAuthorized: () => Promise.reject(crash) })]);

    const { failures } = await restoreSession(config);

    expect(failures).toMatchObject([{ error: { code: "E_SESSION_RESTORE_FAILED", cause: crash } }]);
  });

  test("time comes from the injected env", async () => {
    const wallet = mockWallet();
    const { load } = browser();
    await use(load([wallet]), "mock");
    const isAuthorized = vi.fn(never);
    const config = load([patched(wallet, { isAuthorized })]);
    const timers = new Set<() => void>();
    const env: CoreEnv = {
      schedule(run) {
        timers.add(run);
        return () => timers.delete(run);
      },
    };

    const restoring = restoreSession(config, { env });
    await expect.poll(() => isAuthorized.mock.calls.length).toBe(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(projectWalletState(config)).toEqual({ status: "loading" });
    for (const run of timers) run();

    expect((await restoring).failures).toHaveLength(1);
    expect(timers.size).toBe(0);
  });
});

describe("a user who acts while a session is being restored", () => {
  test("keeps the wallet they chose", async () => {
    const { config, settle } = await restoringSlowWallet();
    await use(config, "quick");
    await expect(settle()).resolves.toEqual({ restored: [], failures: [] });
    expect(connectedIds(config)).toEqual(["quick"]);
  });

  test("ends up disconnected, not loading, when that wallet fails", async () => {
    const { config, settle } = await restoringSlowWallet();
    await use(config, "failing").catch(() => {});
    await settle();
    expect(projectWalletState(config)).toEqual({ status: "disconnected" });
    expect(config.state.status).toBe("disconnected");
  });

  test("stays disconnected if they disconnect, on this page and the next", async () => {
    const { config, slow, settle, reload } = await restoringSlowWallet();
    await disconnectWallet(config);
    await settle();
    expect(projectWalletState(config)).toEqual({ status: "disconnected" });
    await expect(slow.provider.request({ method: "eth_accounts" })).resolves.toEqual([]);

    const next = reload();
    await restoreSession(next);
    expect(projectWalletState(next)).toEqual({ status: "disconnected" });
  });

  test("stays disconnected if they disconnect before it has begun, and on the next page", async () => {
    const { load } = browser();
    const wallets = [mockWallet({ isAuthorized: true })];
    await use(load(wallets), "mock");
    const config = load(wallets);
    const restoring = restoreSession(config);
    await disconnectWallet(config);
    await restoring;
    expect(projectWalletState(config)).toEqual({ status: "disconnected" });

    const next = load(wallets);
    await restoreSession(next);
    expect(projectWalletState(next)).toEqual({ status: "disconnected" });
  });

  test("stays disconnected when the wallet logs out slowly and the restore finishes first", async () => {
    const wallet = mockWallet();
    const { load } = browser();
    await use(load([wallet]), "mock");
    const authorization = deferred<boolean>();
    const logout = deferred<void>();
    const config = load([
      patched(wallet, {
        isAuthorized: () => authorization.promise,
        disconnect: () => logout.promise,
      }),
    ]);
    const restoring = restoreSession(config);
    await expect.poll(() => config.state.status).toBe("reconnecting");

    const disconnecting = disconnectWallet(config);
    authorization.resolve(true);
    await restoring;
    logout.resolve();
    await disconnecting;

    expect(projectWalletState(config)).toEqual({ status: "disconnected" });
  });

  test("is not reconnected later by an extension that was still loading", async () => {
    vi.stubGlobal("window", new EventTarget());
    const extension = mockWallet({ rdns: "org.example.one" });
    const { load } = browser();
    const stop = extension.announce();
    await use(load([]), "org.example.one");
    stop();

    const config = load([]);
    const restoring = restoreSession(config);
    await expect.poll(() => config.state.status).toBe("reconnecting");
    await disconnectWallet(config);
    extension.announce();
    await restoring;
    expect(projectWalletState(config)).toEqual({ status: "disconnected" });

    const next = load([]);
    await restoreSession(next);
    expect(projectWalletState(next)).toEqual({ status: "disconnected" });
  });
});

/** A wallet for development, which asks to be connected on a first visit. */
const eager = (id = "eager"): CreateConnectorFn =>
  patched(mockWallet({ id, isAuthorized: true }), {
    [Symbol.for("cropskit.autoConnect")]: true,
  });

/** A first visit, up to where the wallet is connected but storage has yet to hear of it. */
async function connectedBeforeStorage() {
  const { load, slowDown } = browser();
  const wallets = [eager(), mockWallet({ id: "chosen" })];
  const written = deferred<void>();
  slowDown(written.promise);
  const config = load(wallets);
  const restoring = restoreSession(config);
  await expect.poll(() => connectedIds(config)).toEqual(["eager"]);
  const finish = async () => {
    written.resolve();
    await restoring;
    await vi.advanceTimersByTimeAsync(0);
    const next = load(wallets);
    await restoreSession(next);
    return connectedIds(next);
  };
  return { config, restoring, finish };
}

describe("a wallet that connects on a first visit", () => {
  test("is the last-used one from then on", async () => {
    const { finish } = await connectedBeforeStorage();
    await expect(finish()).resolves.toEqual(["eager"]);
  });

  test("does not take the place of a wallet that the user connects right after it", async () => {
    const { config, finish } = await connectedBeforeStorage();
    await use(config, "chosen");
    await expect(finish()).resolves.toEqual(["chosen"]);
  });

  test("does not do so either when storage takes longer than the restore waits for", async () => {
    const { config, restoring, finish } = await connectedBeforeStorage();
    await vi.advanceTimersByTimeAsync(3_000);
    await restoring;
    await use(config, "chosen");
    await expect(finish()).resolves.toEqual(["chosen"]);
  });

  test("does not come back after the user disconnects right after it", async () => {
    const { config, finish } = await connectedBeforeStorage();
    await disconnectWallet(config);
    await expect(finish()).resolves.toEqual([]);
  });

  test("is not even asked when the user disconnects at once", async () => {
    const isAuthorized = vi.fn(async () => true);
    const { load } = browser();
    const wallets = [patched(eager(), { isAuthorized })];
    const config = load(wallets);
    const restoring = restoreSession(config);
    await disconnectWallet(config);
    await expect(restoring).resolves.toEqual({ restored: [], failures: [] });
    expect(projectWalletState(config)).toEqual({ status: "disconnected" });

    const next = load(wallets);
    await restoreSession(next);
    expect(projectWalletState(next)).toEqual({ status: "disconnected" });
    expect(isAuthorized).not.toHaveBeenCalled();
  });
});

describe("disconnecting", () => {
  test("ends every connection in one call, and a reload stays disconnected", async () => {
    const wallets = ["a", "b", "c"].map((id) => mockWallet({ id }));
    const { load } = browser();
    const config = load(wallets);
    for (const id of ["a", "b", "c"]) await use(config, id);
    expect(connectedIds(config)).toEqual(["a", "b", "c"]);

    await expect(disconnectWallet(config)).resolves.toEqual({ failures: [] });

    expect(projectWalletState(config)).toEqual({ status: "disconnected" });
    const reloaded = load(wallets);
    await restoreSession(reloaded, { multiConnection: true });
    expect(projectWalletState(reloaded)).toEqual({ status: "disconnected" });
  });

  test("clears the wallets wagmi's own reconnect brought back", async () => {
    const config = await reloadAfterUsing(
      "b",
      ["a", "b", "c"].map((id) => mockWallet({ id, isAuthorized: true })),
    );
    await reconnect(config);
    expect(connectedIds(config)).toHaveLength(3);

    await disconnectWallet(config);
    expect(projectWalletState(config)).toEqual({ status: "disconnected" });
  });

  test.each([
    ["throws", () => Promise.reject(new Error("The vendor is down."))],
    ["never answers", never],
  ])("succeeds and is not undone by a reload when the wallet %s", async (_, logout) => {
    const wallet = mockWallet();
    const { load } = browser();
    const config = load([patched(wallet, { disconnect: logout })]);
    await use(config, "mock");

    const disconnecting = disconnectWallet(config, { deadlineMs: 1_000 });
    await vi.advanceTimersByTimeAsync(1_000);

    expect((await disconnecting).failures).toMatchObject([
      { connector: { id: "mock" }, error: { code: "E_DISCONNECT_FAILED" } },
    ]);
    expect(projectWalletState(config)).toEqual({ status: "disconnected" });
    const reloaded = load([wallet]);
    await restoreSession(reloaded);
    expect(projectWalletState(reloaded)).toEqual({ status: "disconnected" });
  });

  test("lets the user connect again", async () => {
    const config = browser().load([mockWallet()]);
    await use(config, "mock");
    await disconnectWallet(config);
    await use(config, "mock");
    expect(projectWalletState(config)).toMatchObject({ status: "connected" });
  });

  test("still hears a wallet that connects from its own UI", async () => {
    vi.stubGlobal("window", new EventTarget());
    const extension = mockWallet({ rdns: "org.example.one", accounts: [ALICE] });
    extension.announce();
    const config = browser().load([]);
    await use(config, "org.example.one");
    await disconnectWallet(config);

    extension.emitAccountsChanged([ALICE]);
    await vi.advanceTimersByTimeAsync(0);
    expect(projectWalletState(config)).toMatchObject({ status: "connected", address: ALICE });
  });

  test("keeps a wallet the user connects while a slow logout is still running", async () => {
    const slowLogout = patched(mockWallet({ id: "old" }), { disconnect: never });
    const config = browser().load([slowLogout, mockWallet({ id: "new" })]);
    await use(config, "old");
    const disconnecting = disconnectWallet(config, { deadlineMs: 1_000 });
    await use(config, "new");
    await vi.advanceTimersByTimeAsync(1_000);
    await disconnecting;
    expect(projectWalletState(config)).toMatchObject({
      status: "connected",
      connector: { id: "new" },
    });
  });

  test("is harmless when nothing is connected", async () => {
    const config = browser().load([mockWallet()]);
    await expect(disconnectWallet(config)).resolves.toEqual({ failures: [] });
  });
});

test("a page load without a session is quiet", async () => {
  const fetch = vi.fn();
  const socket = vi.fn();
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("WebSocket", socket);
  const wallet = mockWallet({ isAuthorized: true });
  const { load, writes } = browser();
  const config = load([wallet]);
  await vi.advanceTimersByTimeAsync(0);
  const writesByWagmi = writes();

  await expect(restoreSession(config)).resolves.toEqual({ restored: [], failures: [] });
  await vi.advanceTimersByTimeAsync(60_000);

  expect(projectWalletState(config)).toEqual({ status: "disconnected" });
  expect(writes()).toBe(writesByWagmi);
  expect(wallet.promptCount()).toBe(0);
  expect(fetch).not.toHaveBeenCalled();
  expect(socket).not.toHaveBeenCalled();
});

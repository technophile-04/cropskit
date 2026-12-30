// @vitest-environment jsdom
import {
  disconnectWallet,
  getWalletMeta,
  normalizeError,
  projectWalletState,
  restoreSession,
} from "@cropskit/core";
import {
  clearDevWallet,
  devWallet,
  type DevWalletOptions,
  exportDevPrivateKey,
  getDevPrivateKey,
  getDevWalletWarning,
  setDevPrivateKey,
} from "@cropskit/dev";
import { mockWallet } from "@cropskit/testing";
import {
  connect,
  type Connector,
  createConfig,
  type CreateConnectorFn,
  createStorage,
  disconnect,
  switchChain,
} from "@wagmi/core";
import { type Chain, createClient, http } from "viem";
import { foundry, localhost, mainnet } from "viem/chains";
import { beforeEach, describe, expect, onTestFinished, test, vi } from "vite-plus/test";
import { startStandIn } from "./local-chain.ts";

// The first two accounts of every Hardhat and Anvil node.
const ALICE = {
  address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
  privateKey: "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
} as const;
const BOB = {
  address: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
  privateKey: "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
} as const;

/** A page load of an app that has a Dev Wallet. */
function open(
  options?: DevWalletOptions,
  chains: readonly [Chain, ...Chain[]] = [foundry],
  others: CreateConnectorFn[] = [],
) {
  const config = createConfig({
    chains,
    connectors: [devWallet(options), ...others],
    transports: Object.fromEntries(chains.map(({ id }) => [id, http()])),
    storage: createStorage({ storage: window.localStorage }),
  });
  const [connector]: readonly Connector[] = config.connectors;
  if (!connector) throw new Error("The app has no connector.");
  return { config, connector, login: () => connect(config, { connector }) };
}

/** A page load, up to where the app knows who the user is. */
async function visit(...args: Parameters<typeof open>) {
  const app = open(...args);
  await restoreSession(app.config);
  return { ...app, state: () => projectWalletState(app.config) };
}

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe("the key", () => {
  test("is not made by loading, restoring or reading, only by connecting", async () => {
    const { config, login } = open();
    await restoreSession(config);
    expect(getDevPrivateKey()).toBeUndefined();
    expect(window.sessionStorage).toHaveLength(0);

    const { accounts } = await login();

    expect(getDevPrivateKey()).toMatch(/^0x[0-9a-f]{64}$/);
    expect(projectWalletState(config)).toMatchObject({
      status: "connected",
      address: accounts[0],
      chain: { id: 31337 },
    });
  });

  test("stays the same after a reload and after a disconnect", async () => {
    const first = open();
    const { accounts } = await first.login();
    const key = getDevPrivateKey();

    const second = open();
    await restoreSession(second.config);
    expect(projectWalletState(second.config)).toMatchObject({ address: accounts[0] });

    await disconnect(second.config);
    const third = open();
    await restoreSession(third.config);
    expect(projectWalletState(third.config).status).toBe("disconnected");
    await expect(third.login()).resolves.toMatchObject({ accounts });
    expect(getDevPrivateKey()).toBe(key);
  });

  test("is the one that was set before connecting", async () => {
    setDevPrivateKey(ALICE.privateKey);
    await expect(open().login()).resolves.toMatchObject({ accounts: [ALICE.address] });
    expect(exportDevPrivateKey()).toBe(ALICE.privateKey);
  });

  test("cannot be exported before there is one", () => {
    expect(() => exportDevPrivateKey()).toThrow("Connect the Dev Wallet once");
    expect(getDevPrivateKey()).toBeUndefined();
  });

  test("is not replaced by something that is no private key", () => {
    setDevPrivateKey(ALICE.privateKey);
    expect(() => setDevPrivateKey("0x1234")).toThrow();
    expect(getDevPrivateKey()).toBe(ALICE.privateKey);
  });

  test("changes the account of a connected wallet, and connects no other", async () => {
    const [connected, idle] = [open(), open()];
    await connected.login();

    setDevPrivateKey(BOB.privateKey);

    await expect
      .poll(() => projectWalletState(connected.config))
      .toMatchObject({ status: "connected", address: BOB.address });
    expect(projectWalletState(idle.config).status).toBe("disconnected");
  });

  test("ends the connection when it is cleared, also after a reload", async () => {
    const { config, login } = open();
    await login();

    clearDevWallet();

    await expect.poll(() => projectWalletState(config).status).toBe("disconnected");
    expect(getDevPrivateKey()).toBeUndefined();
    const reloaded = open();
    await restoreSession(reloaded.config);
    expect(projectWalletState(reloaded.config).status).toBe("disconnected");
  });

  test("lasts longer than the tab, and reaches other tabs, only with `local` storage", async () => {
    const local = open({ storage: "local" });
    await local.login();
    const key = getDevPrivateKey({ storage: "local" });
    expect(key).toBeDefined();
    expect(window.sessionStorage).toHaveLength(0);

    // Another tab replaces the key. Browsers tell every tab but the one that did it.
    const [name = ""] = Object.keys(window.localStorage).filter(
      (item) => window.localStorage.getItem(item) === key,
    );
    window.localStorage.setItem(name, BOB.privateKey);
    window.dispatchEvent(new StorageEvent("storage", { key: name }));

    await expect
      .poll(() => projectWalletState(local.config))
      .toMatchObject({ address: BOB.address });
  });

  test("can be fixed by the app, which stores nothing", async () => {
    const { config, login } = open({ privateKey: ALICE.privateKey });
    await expect(login()).resolves.toMatchObject({ accounts: [ALICE.address] });
    expect(getDevPrivateKey()).toBeUndefined();
    clearDevWallet();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(projectWalletState(config)).toMatchObject({ address: ALICE.address });
  });

  test("explains itself when the browser refuses to store it", async () => {
    vi.stubGlobal("sessionStorage", {
      getItem: () => null,
      setItem() {
        throw new DOMException("Full.", "QuotaExceededError");
      },
    });
    onTestFinished(() => void vi.unstubAllGlobals());
    const reason = await open()
      .login()
      .then(() => "connected", normalizeError);
    expect(reason).toMatchObject({ code: "E_STORAGE_UNAVAILABLE" });
  });
});

describe("the name", () => {
  test("is the app's own, and still warns about live networks", () => {
    expect(open({ name: "Burner" }).connector.name).toBe("Burner");
    const live = open({ name: "Burner", allowLiveNetworks: true }, [mainnet, foundry]);
    expect(live.connector.name).toBe("Burner (live networks)");
  });
});

test("shows the app's own icon, and none by default", () => {
  const icon = "data:image/svg+xml,<svg/>";
  expect(open({ icon }).connector.icon).toBe(icon);
  expect(open().connector.icon).toBeUndefined();
});

describe("autoConnect", () => {
  const auto = { autoConnect: true };

  test("connects on the first visit, and is the same account after a reload", async () => {
    const first = await visit(auto);
    const state = first.state();
    expect(state).toMatchObject({ status: "connected", chain: { id: foundry.id } });
    expect(getDevPrivateKey()).toBeDefined();
    const { address } = Object(state);
    expect((await visit(auto)).state()).toMatchObject({ status: "connected", address });
    // It is a session like any other, also for an app that turns the option off.
    expect((await visit()).state()).toMatchObject({ status: "connected", address });
  });

  test("connects in a new tab too, where there is no key yet", async () => {
    await visit(auto);
    window.sessionStorage.clear();
    expect((await visit(auto)).state()).toMatchObject({ status: "connected" });
    window.sessionStorage.clear();
    expect((await visit()).state()).toEqual({ status: "disconnected" });
  });

  test.each<[string, (app: Awaited<ReturnType<typeof visit>>) => unknown]>([
    ["disconnects with wagmi", ({ config }) => disconnect(config)],
    ["disconnects with cropskit", ({ config }) => disconnectWallet(config)],
    ["clears the key", () => clearDevWallet()],
  ])("stays off after the user %s, until they connect again", async (_, leave) => {
    const app = await visit(auto);
    expect(app.state()).toMatchObject({ status: "connected" });
    await leave(app);
    await expect.poll(app.state).toEqual({ status: "disconnected" });
    for (const isNewTab of [false, true]) {
      if (isNewTab) window.sessionStorage.clear();
      expect((await visit(auto)).state()).toEqual({ status: "disconnected" });
    }
    await open(auto).login();
    expect((await visit(auto)).state()).toMatchObject({ status: "connected" });
  });

  test("stays off for a user who disconnects before it is done", async () => {
    const { config } = open(auto);
    const started = new Promise<void>((resolve) => {
      config.subscribe(
        ({ status }) => status,
        (status) => status === "reconnecting" && resolve(),
      );
    });
    const restoring = restoreSession(config);
    await started;
    await disconnectWallet(config);
    await restoring;
    expect(projectWalletState(config)).toEqual({ status: "disconnected" });
    expect((await visit(auto)).state()).toEqual({ status: "disconnected" });
  });

  test("stays off for a user who disconnects at once", async () => {
    const { config } = open(auto);
    const restoring = restoreSession(config);
    await disconnectWallet(config);
    await restoring;
    expect(projectWalletState(config)).toEqual({ status: "disconnected" });
    expect(getDevPrivateKey()).toBeUndefined();
    expect((await visit(auto)).state()).toEqual({ status: "disconnected" });
  });

  test("leaves a user of another wallet alone, whether or not that wallet comes back", async () => {
    const visitWith = (other: CreateConnectorFn) => visit(auto, [foundry], [other]);
    const wallet = mockWallet({ id: "other" });
    const { config } = open(auto, [foundry], [wallet]);
    const other = config.connectors.find(({ id }) => id === "other");
    if (!other) throw new Error("The app has no other wallet.");
    await connect(config, { connector: other });

    expect((await visitWith(wallet)).state()).toMatchObject({ connector: { id: "other" } });
    // As if the user had revoked the site in that wallet.
    const revoked = mockWallet({ id: "other" });
    expect((await visitWith(revoked)).state()).toEqual({ status: "disconnected" });
    expect(getDevPrivateKey()).toBeUndefined();
  });

  test("never starts on a live network, whatever is allowed", async () => {
    const allowed = { ...auto, allowLiveNetworks: true };
    expect((await visit(allowed, [mainnet])).state()).toEqual({ status: "disconnected" });
    expect((await visit(auto, [mainnet])).state()).toEqual({ status: "disconnected" });
    expect(getDevPrivateKey()).toBeUndefined();
    expect((await visit(allowed, [mainnet, foundry])).state()).toMatchObject({
      status: "connected",
      chain: { id: foundry.id },
    });
  });

  test("goes back to a live network that the user moved to, if the app still allows it", async () => {
    const allowed = { ...auto, allowLiveNetworks: true };
    const { config } = await visit(allowed, [foundry, mainnet]);
    await switchChain(config, { chainId: mainnet.id });
    const { address } = Object(projectWalletState(config));

    const session = { status: "connected", address, chain: { id: mainnet.id } };
    expect((await visit(allowed, [foundry, mainnet])).state()).toMatchObject(session);
    expect((await visit(allowed, [mainnet])).state()).toMatchObject(session);
    expect((await visit(auto, [foundry, mainnet])).state()).toMatchObject({
      status: "connected",
      chain: { id: foundry.id },
    });
  });

  test("stays off live networks once nothing says that the user had it last", async () => {
    const allowed = { ...auto, allowLiveNetworks: true };
    const { config } = await visit(allowed, [foundry, mainnet]);
    await switchChain(config, { chainId: mainnet.id });
    await config.storage?.removeItem("recentConnectorId");

    expect((await visit(allowed, [mainnet])).state()).toEqual({ status: "disconnected" });
    expect((await visit(allowed, [foundry, mainnet])).state()).toMatchObject({
      status: "connected",
      chain: { id: foundry.id },
    });
  });

  test("goes back to a live network next to the wallet used last, for an app that restores all", async () => {
    const allowed = { ...auto, allowLiveNetworks: true };
    const wallet = mockWallet({ id: "other" });
    const args = [allowed, [foundry, mainnet], [wallet]] satisfies Parameters<typeof open>;
    const { config } = await visit(...args);
    await switchChain(config, { chainId: mainnet.id });
    const other = config.connectors.find(({ id }) => id === "other");
    if (!other) throw new Error("The app has no other wallet.");
    await connect(config, { connector: other });

    const next = open(...args);
    await restoreSession(next.config, { multiConnection: true });
    const sessions = [...next.config.state.connections.values()];
    expect(sessions.map(({ connector, chainId }) => [connector.id, chainId])).toEqual([
      ["other", mainnet.id],
      ["devWallet", mainnet.id],
    ]);
  });

  test("is restored when the record of the last-used wallet cannot be read", async () => {
    const allowed = { ...auto, allowLiveNetworks: true };
    const chains: Parameters<typeof open>[1] = [localhost, foundry, mainnet];
    const { config } = await visit(allowed, chains);
    const reload = async () => {
      window.localStorage.setItem("wagmi.recentConnectorId", "{not JSON");
      return (await visit(allowed, chains)).state();
    };
    await switchChain(config, { chainId: foundry.id });
    expect(await reload()).toMatchObject({ status: "connected", chain: { id: foundry.id } });
    // Nothing says that it is still theirs, so this is as good as a first visit.
    await switchChain(config, { chainId: mainnet.id });
    expect(await reload()).toMatchObject({ status: "connected", chain: { id: localhost.id } });
  });

  test("takes no live network from a last-used wallet that can be read only the second time", async () => {
    const allowed = { ...auto, allowLiveNetworks: true };
    const wallet = mockWallet({ id: "other" });
    const args = [allowed, [foundry, mainnet], [wallet]] satisfies Parameters<typeof open>;
    const { config } = await visit(...args);
    await switchChain(config, { chainId: mainnet.id });
    const other = config.connectors.find(({ id }) => id === "other");
    if (!other) throw new Error("The app has no other wallet.");
    await connect(config, { connector: other });

    // oxlint-disable-next-line typescript/unbound-method -- It gets its `this` back below.
    const read = Storage.prototype.getItem;
    let failures = 1;
    const flaky = vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (
      this: Storage,
      key,
    ) {
      if (key === "wagmi.recentConnectorId" && failures-- > 0) throw new Error("Busy.");
      return read.call(this, key);
    });
    const next = await visit(...args);
    flaky.mockRestore();
    // As on a first visit: on a local chain. The user's own choice is still there after a reload.
    expect(next.state()).toMatchObject({ connector: { id: "devWallet" }, chain: foundry });
    expect((await visit(...args)).state()).toMatchObject({ connector: { id: "other" } });
  });

  /** Page loads of an app whose chains are all at one local node, which keeps what it is asked. */
  async function onNode(options: DevWalletOptions, chains: readonly [Chain, ...Chain[]]) {
    const node = await startStandIn("anvil");
    onTestFinished(node.stop);
    const load = async () => {
      const config = createConfig({
        chains,
        connectors: [devWallet({ ...auto, ...options })],
        transports: Object.fromEntries(chains.map(({ id }) => [id, http(node.url)])),
        storage: createStorage({ storage: window.localStorage }),
      });
      await restoreSession(config);
      return config;
    };
    return { node, load };
  }

  test.each([{}, { impersonateAddress: BOB.address }])(
    "asks the chain nothing until the app does, with %o",
    async (account) => {
      const { node, load } = await onNode(account, [foundry]);
      await load();
      const config = await load();
      expect(projectWalletState(config)).toMatchObject({ status: "connected", chain: foundry });
      expect(node.calls).toEqual([]);

      const provider: any = await config.connectors[0]?.getProvider();
      await expect(provider.request({ method: "eth_chainId" })).resolves.toBe("0x7a69");
      expect(node.calls).toEqual([]);
      await provider.request({ method: "eth_blockNumber" });
      expect(node.calls.map(({ method }) => method)).toEqual(["eth_blockNumber"]);
    },
  );

  test("asks a live network nothing either when it goes back there", async () => {
    const { node, load } = await onNode({ allowLiveNetworks: true }, [foundry, mainnet]);
    await switchChain(await load(), { chainId: mainnet.id });
    expect(projectWalletState(await load())).toMatchObject({ chain: { id: mainnet.id } });
    expect(node.calls).toEqual([]);
  });

  test("needs storage, or it could not remember that the user disconnected", async () => {
    const config = createConfig({
      chains: [foundry],
      connectors: [devWallet(auto)],
      transports: { [foundry.id]: http() },
      storage: null,
    });
    await restoreSession(config);
    expect(projectWalletState(config)).toEqual({ status: "disconnected" });
  });
});

/** An app with a `client` in place of `transports`, connected without a look at the session. */
async function withClient() {
  const node = await startStandIn("anvil");
  onTestFinished(node.stop);
  const config = createConfig({
    chains: [foundry],
    connectors: [devWallet()],
    client: ({ chain }) => createClient({ chain, transport: http(node.url) }),
    storage: createStorage({ storage: window.localStorage }),
  });
  const [connector]: readonly Connector[] = config.connectors;
  if (!connector) throw new Error("The app has no connector.");
  const login = async () => {
    await connect(config, { connector });
    const provider: any = await connector.getProvider();
    return () => provider.request({ method: "eth_blockNumber" });
  };
  return { config, node, login };
}

describe("the app's own way to reach a chain", () => {
  test("is its `client`, when the config has that in place of `transports`", async () => {
    const { config, node, login } = await withClient();
    await restoreSession(config);
    const readBlock = await login();
    await expect(readBlock()).resolves.toBe("0x0");
    expect(node.calls.map(({ method }) => method)).toEqual(["eth_blockNumber"]);
  });

  test("is that `client` too when the session is looked at only after connecting", async () => {
    const { config, node, login } = await withClient();
    const readBlock = await login();
    await restoreSession(config);
    await expect(readBlock()).resolves.toBe("0x0");
    expect(node.calls.map(({ method }) => method)).toEqual(["eth_blockNumber"]);
  });
});

describe("chains", () => {
  test("are reached at their own address when the app's `transports` leave them out", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string | URL | Request) => {
      asked.push(url instanceof Request ? url.url : String(url));
      return Response.json({ jsonrpc: "2.0", id: 1, result: "0x5" });
    });
    onTestFinished(() => void vi.unstubAllGlobals());
    const transports: Record<number, ReturnType<typeof http>> = { [foundry.id]: http("http://a") };
    const config = createConfig({
      chains: [localhost, foundry],
      connectors: [devWallet()],
      transports,
      storage: createStorage({ storage: window.localStorage }),
    });
    await restoreSession(config);
    const [connector]: readonly Connector[] = config.connectors;
    if (!connector) throw new Error("The app has no connector.");
    await connect(config, { connector });
    const provider: any = await connector.getProvider();
    await expect(provider.request({ method: "eth_blockNumber" })).resolves.toBe("0x5");
    expect(asked).toEqual([expect.stringContaining(localhost.rpcUrls.default.http[0])]);
  });

  test("starts on the first local chain, and keeps to the chain across a reload", async () => {
    const chains: Parameters<typeof open>[1] = [mainnet, localhost, foundry];
    const { config, connector } = open({}, chains);
    await expect(connect(config, { connector })).resolves.toMatchObject({ chainId: 1337 });
    await switchChain(config, { chainId: foundry.id });
    expect(projectWalletState(config)).toMatchObject({ chain: { id: foundry.id } });

    const reloaded = open({}, chains);
    await restoreSession(reloaded.config);
    expect(projectWalletState(reloaded.config)).toMatchObject({ chain: { id: foundry.id } });
  });

  test("refuses to leave the local chains, and stays connected", async () => {
    const { config, login } = open({}, [foundry, mainnet]);
    await login();
    const error = await switchChain(config, { chainId: mainnet.id }).then(
      () => undefined,
      normalizeError,
    );
    expect(error?.code).toBe("E_UNSUPPORTED_CHAIN");
    expect(String(error?.toJSON().cause)).toContain("allowLiveNetworks");
    expect(projectWalletState(config)).toMatchObject({ status: "connected", chain: foundry });
  });

  test("stays out of the picker of an app without local chains, and makes no key there", async () => {
    const { connector, login } = open({}, [mainnet]);
    expect(getWalletMeta(connector)).toEqual({ group: "dev", presents: "inline", listed: false });
    const error = await login().then(() => undefined, normalizeError);
    expect(error?.code).toBe("E_UNSUPPORTED_CHAIN");
    expect(String(error?.toJSON().cause)).toContain("31337");
    expect(getDevPrivateKey()).toBeUndefined();
  });

  test("on live networks, says so in its name and to code that asks", async () => {
    const { config, connector, login } = open({ allowLiveNetworks: true }, [mainnet, foundry]);
    expect(connector.name).toBe("Dev Wallet (live networks)");
    expect(getWalletMeta(connector).listed).toBe(true);
    expect(getDevWalletWarning(connector)).toEqual({
      code: "W_LIVE_NETWORKS",
      chainIds: [mainnet.id],
      message: expect.stringContaining("not a safe place for real funds"),
    });
    await expect(login()).resolves.toMatchObject({ chainId: foundry.id });
    await switchChain(config, { chainId: mainnet.id });
    expect(projectWalletState(config)).toMatchObject({ chain: { id: mainnet.id } });
  });

  test("has nothing to warn about on local chains, whatever is allowed", () => {
    const { connector } = open({ allowLiveNetworks: true });
    expect(connector.name).toBe("Dev Wallet");
    expect(getWalletMeta(connector)).toEqual({ group: "dev", presents: "inline", listed: true });
    expect(getDevWalletWarning(connector)).toBeUndefined();
  });
});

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

  test("leaves a user of another wallet alone, even once that wallet is gone", async () => {
    const failing = mockWallet({ id: "other" });
    const others = [failing];
    const before = open(auto, [foundry], others);
    const other = before.config.connectors.find(({ id }) => id === "other");
    if (!other) throw new Error("The app has no other wallet.");
    await connect(before.config, { connector: other });
    other.disconnect = () => Promise.reject(new Error("No."));
    await disconnectWallet(before.config);
    expect((await visit(auto, [foundry], others)).state()).toEqual({ status: "disconnected" });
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

describe("the app's own way to reach a chain", () => {
  test("is its `client`, when the config has that in place of `transports`", async () => {
    const node = await startStandIn("anvil");
    onTestFinished(node.stop);
    const config = createConfig({
      chains: [foundry],
      connectors: [devWallet()],
      client: ({ chain }) => createClient({ chain, transport: http(node.url) }),
      storage: createStorage({ storage: window.localStorage }),
    });
    await restoreSession(config);
    const [connector]: readonly Connector[] = config.connectors;
    if (!connector) throw new Error("The app has no connector.");
    await connect(config, { connector });
    const provider: any = await connector.getProvider();
    await expect(provider.request({ method: "eth_blockNumber" })).resolves.toBe("0x0");
    expect(node.calls.map(({ method }) => method)).toContain("eth_blockNumber");
  });
});

describe("chains", () => {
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

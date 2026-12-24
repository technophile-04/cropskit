// @vitest-environment jsdom
import { getWalletMeta, normalizeError, projectWalletState, restoreSession } from "@cropskit/core";
import {
  clearDevWallet,
  devWallet,
  type DevWalletOptions,
  exportDevPrivateKey,
  getDevPrivateKey,
  getDevWalletWarning,
  setDevPrivateKey,
} from "@cropskit/dev";
import {
  connect,
  type Connector,
  createConfig,
  createStorage,
  disconnect,
  switchChain,
} from "@wagmi/core";
import { type Chain, http } from "viem";
import { foundry, localhost, mainnet } from "viem/chains";
import { beforeEach, describe, expect, onTestFinished, test, vi } from "vite-plus/test";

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
function open(options?: DevWalletOptions, chains: readonly [Chain, ...Chain[]] = [foundry]) {
  const config = createConfig({
    chains,
    connectors: [devWallet(options)],
    transports: Object.fromEntries(chains.map(({ id }) => [id, http()])),
    storage: createStorage({ storage: window.localStorage }),
  });
  const [connector]: readonly Connector[] = config.connectors;
  if (!connector) throw new Error("The app has no connector.");
  return { config, connector, login: () => connect(config, { connector }) };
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

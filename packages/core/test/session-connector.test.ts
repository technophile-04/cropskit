import {
  connect,
  type Connector,
  type CreateConnectorFn,
  createConfig,
  createStorage,
  disconnect,
  getConnection,
  switchChain,
} from "@wagmi/core";
import {
  disconnectWallet,
  getWalletMeta,
  normalizeError,
  projectWalletState,
  restoreSession,
} from "@cropskit/core";
import { sessionConnector, type SessionConnectorOptions } from "@cropskit/core/session";
import { type MockWalletOptions, mockWallet } from "@cropskit/testing";
import { runAdapterConformanceSuite } from "@cropskit/testing/conformance";
import type { EIP1193Provider } from "viem";
import { http } from "viem";
import { base, mainnet } from "viem/chains";
import { describe, expect, onTestFinished, test, vi } from "vite-plus/test";
import { deferred, hold } from "./hold.ts";

const ALICE = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const BOB = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";
const refuse = () => Promise.reject(Object.assign(new Error("User rejected."), { code: 4001 }));

/** An authentication product with its own login and its own idea of who is logged in. */
function vendor(options: MockWalletOptions = {}) {
  let user: EIP1193Provider | null = null;
  const subscribers = new Set<(provider: EIP1193Provider | null) => void>();
  const signer = (accounts: MockWalletOptions["accounts"] = [ALICE]) =>
    mockWallet({ accounts, isAuthorized: true, ...options });
  const wallet = signer();
  /** Like a real SDK, this tells everyone, including whoever caused it. */
  const become = (next: EIP1193Provider | null) => {
    user = next;
    for (const notify of subscribers) notify(next);
  };
  const session = {
    restore: vi.fn(async () => user),
    login: vi.fn(async () => {
      become(wallet.provider);
      return wallet.provider;
    }),
    logout: vi.fn(async () => become(null)),
    subscribe(onChange: (provider: EIP1193Provider | null) => void) {
      subscribers.add(onChange);
      return () => void subscribers.delete(onChange);
    },
  };
  return { session, wallet, signer, become };
}

runAdapterConformanceSuite("sessionConnector", (scenario) => {
  const { session, become } = vendor();
  if (scenario === "cancels")
    session.login.mockRejectedValue(new DOMException("Closed.", "AbortError"));
  if (scenario === "never-restores") session.restore.mockReturnValue(never());
  return {
    connector: sessionConnector({ id: "vendor", name: "Vendor", session, restoreTimeoutMs: 200 }),
    promptCount: () => session.login.mock.calls.length,
    endSession: () => become(null),
  };
});

/** An app with one Session Connector. Each `load` is a page load that shares storage. */
function setup(
  options: Partial<SessionConnectorOptions> & { signer?: MockWalletOptions } = {},
  others: CreateConnectorFn[] = [],
) {
  const product = vendor(options.signer);
  const items = new Map<string, string>();
  const load = () => {
    const connectorFn = sessionConnector({
      id: "vendor",
      name: "Vendor",
      session: product.session,
      ...options,
    });
    const config = createConfig({
      chains: [mainnet, base],
      transports: { [mainnet.id]: http(), [base.id]: http() },
      connectors: [connectorFn, ...others],
      multiInjectedProviderDiscovery: false,
      storage: createStorage({
        storage: {
          getItem: (key) => items.get(key),
          setItem: (key, value) => void items.set(key, value),
          removeItem: (key) => void items.delete(key),
        },
      }),
    });
    const [connector]: readonly Connector[] = config.connectors;
    if (!connector) throw new Error("The app has no connector.");
    const events: string[] = [];
    for (const event of ["connect", "change", "disconnect"] as const)
      connector.emitter.on(event, () => void events.push(event));
    return { config, connector, events, login: () => connect(config, { connector }) };
  };
  return { ...product, load, page: load() };
}
const codeOf = (attempt: Promise<unknown>) =>
  attempt.then(
    () => "connected",
    (error: unknown) => normalizeError(error).code,
  );

const never = () => new Promise<never>(() => {});

describe("connecting", () => {
  test("reuses a session the vendor still has instead of logging in again", async () => {
    const { page, session, wallet, become } = setup();
    become(null);
    session.restore.mockResolvedValue(wallet.provider);
    await page.login();
    expect(getConnection(page.config)).toMatchObject({ status: "connected", address: ALICE });
    expect(session.login).not.toHaveBeenCalled();
  });

  test.each([
    ["never answers", never],
    ["fails", () => Promise.reject(new Error("The vendor is down."))],
  ])("logs in when the check for a session %s", async (_, restore) => {
    const { page, session } = setup({ restoreTimeoutMs: 20 });
    session.restore.mockImplementation(restore);
    await page.login();
    expect(getConnection(page.config).status).toBe("connected");
    expect(session.login).toHaveBeenCalledOnce();
  });

  test("never logs in while reconnecting", async () => {
    const { page, session } = setup();
    await expect(page.connector.connect({ isReconnecting: true })).rejects.toThrow("Vendor");
    expect(session.login).not.toHaveBeenCalled();
  });

  test.each([
    ["an EIP-1193 rejection", { code: 4001, message: "User closed modal" }, "E_USER_REJECTED"],
    ["an abort", new DOMException("Closed", "AbortError"), "E_USER_REJECTED"],
    ["anything else", new Error("No Ethereum wallet."), "E_INTERNAL"],
  ])("reports %s of the login as what it is", async (_, reason, code) => {
    const { page, session } = setup();
    session.login.mockRejectedValue(reason);
    expect(await codeOf(page.login())).toBe(code);
  });

  test("moves the wallet to the chain the app asks for, and connects even if it refuses", async () => {
    const { page } = setup();
    await connect(page.config, { connector: page.connector, chainId: base.id });
    expect(getConnection(page.config).chainId).toBe(base.id);

    const onSwitchChain = vi.fn(refuse);
    const { page: stubborn } = setup({ signer: { onSwitchChain } });
    await connect(stubborn.config, { connector: stubborn.connector, chainId: base.id });
    expect(getConnection(stubborn.config)).toMatchObject({ status: "connected", chainId: 1 });
    expect(onSwitchChain).toHaveBeenCalledOnce();
  });

  test("offers account capabilities in the shape wagmi asks for", async () => {
    const { page } = setup();
    const { accounts } = await connect(page.config, {
      connector: page.connector,
      withCapabilities: true,
    });
    expect(accounts).toEqual([{ address: ALICE, capabilities: {} }]);
  });

  test("lets the vendor's own window take over unless told otherwise", () => {
    expect(getWalletMeta(setup().page.connector)).toEqual({ presents: "external", listed: true });
    const meta = { presents: "inline", group: "social" } as const;
    expect(getWalletMeta(setup({ meta }).page.connector)).toMatchObject(meta);
  });
});

describe("disconnecting", () => {
  test("logs out of the vendor and reports it once", async () => {
    const { page, session } = setup();
    await page.login();
    await disconnect(page.config);
    expect(session.logout).toHaveBeenCalledOnce();
    expect(page.events).toEqual([]);
    expect(await page.connector.getProvider()).toBeUndefined();
  });

  test("stops listening to the wallet it let go", async () => {
    const { page, wallet } = setup();
    await page.login();
    await disconnectWallet(page.config);
    wallet.emitAccountsChanged([BOB]);
    wallet.emitChainChanged(base.id);
    expect(page.events).toEqual([]);
  });

  test("ends the connection even when the vendor fails to log out", async () => {
    const { page, session } = setup();
    await page.login();
    session.logout.mockRejectedValue(new Error("Offline."));
    const { failures } = await disconnectWallet(page.config);
    expect(failures).toMatchObject([{ error: { code: "E_DISCONNECT_FAILED" } }]);
    expect(projectWalletState(page.config).status).toBe("disconnected");
  });

  test("calls off a login under way, and logs out if it finishes anyway", async () => {
    const { page, session, wallet } = setup();
    const answer = deferred<EIP1193Provider>();
    session.login.mockReturnValue(answer.promise);
    const login = codeOf(page.login());
    await expect.poll(() => session.login.mock.calls.length).toBe(1);

    await page.connector.disconnect();
    expect(await login).toBe("E_USER_REJECTED");
    answer.resolve(wallet.provider);

    await expect.poll(() => session.logout.mock.calls.length).toBe(2);
    expect(await page.connector.getProvider()).toBeUndefined();
  });

  test("does not take a login that it called off for one in the vendor's own UI", async () => {
    const { page, session, wallet, become } = setup();
    const answer = deferred<EIP1193Provider>();
    session.login.mockReturnValue(answer.promise);
    const login = codeOf(page.login());
    await expect.poll(() => session.login.mock.calls.length).toBe(1);
    await page.connector.disconnect();
    expect(await login).toBe("E_USER_REJECTED");

    // The user finishes in the vendor's window, which tells everyone before it answers us.
    become(wallet.provider);
    await new Promise((resolve) => setTimeout(resolve, 20));
    answer.resolve(wallet.provider);
    await expect.poll(() => session.logout.mock.calls.length).toBe(2);
    expect(page.events).toEqual([]);
    expect(await page.connector.getProvider()).toBeUndefined();
  });

  test.each([
    ["accounts", "eth_accounts"],
    ["chain", "eth_chainId"],
  ])("wins from a login that is only waiting for the wallet's %s", async (_, method) => {
    const { page, session, wallet } = setup();
    const wait = hold(wallet.provider, method);
    const login = codeOf(page.login());
    await wait.asked;
    await page.connector.disconnect();
    wait.release();
    expect(await login).toBe("E_USER_REJECTED");
    expect(await page.connector.getProvider()).toBeUndefined();
    expect(await session.restore()).toBeNull();
    expect(getConnection(page.config).status).toBe("disconnected");
  });

  test("does not open the login when disconnected during the check for a session", async () => {
    const { page, session } = setup();
    const answer = deferred<null>();
    session.restore.mockReturnValue(answer.promise);
    const login = codeOf(page.login());
    await expect.poll(() => session.restore.mock.calls.length).toBe(1);
    await page.connector.disconnect();
    answer.resolve(null);
    expect(await login).toBe("E_USER_REJECTED");
    expect(session.login).not.toHaveBeenCalled();
  });
});

/** Logs in, and checks that a logout on the vendor's side still reaches the app. */
async function followsTheVendor({ page, become }: ReturnType<typeof setup>): Promise<void> {
  await page.login();
  expect(getConnection(page.config).status).toBe("connected");
  become(null);
  expect(getConnection(page.config).status).toBe("disconnected");
}

/** Vendors do hang. Whatever they still owe us, the user can go on, and we keep hearing from them. */
describe("a vendor that never answers", () => {
  test("a hung login ends when the user disconnects, and is forgotten", async () => {
    const app = setup();
    app.session.login.mockImplementationOnce(never);
    const login = codeOf(app.page.login());
    await expect.poll(() => app.session.login.mock.calls.length).toBe(1);
    await app.page.connector.disconnect();
    expect(await login).toBe("E_USER_REJECTED");
    await followsTheVendor(app);
  });

  test("a hung login does not hold up the next one", async () => {
    const app = setup();
    app.session.login.mockImplementationOnce(never);
    const hung = codeOf(app.page.login());
    await expect.poll(() => app.session.login.mock.calls.length).toBe(1);
    await followsTheVendor(app);
    expect(await hung).toBe("E_USER_REJECTED");
  });

  test("a login in its own UI is followed after one of ours hung and was called off", async () => {
    const { page, session, wallet, become } = setup();
    session.login.mockImplementationOnce(never);
    const login = codeOf(page.login());
    await expect.poll(() => session.login.mock.calls.length).toBe(1);
    await page.connector.disconnect();
    await login;
    become(wallet.provider);
    await expect
      .poll(() => getConnection(page.config).status, { timeout: 3_000 })
      .toBe("connected");
  });

  test("a hung logout does not hold up the next login", async () => {
    const app = setup();
    await app.page.login();
    app.session.logout.mockImplementationOnce(never);
    await disconnectWallet(app.page.config, { deadlineMs: 20 });
    await followsTheVendor(app);
  });

  test("a hung logout is given up on, and reported", async () => {
    const { page, session } = setup();
    await page.login();
    session.logout.mockImplementationOnce(never);
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const logout = codeOf(page.connector.disconnect());
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await logout).toBe("E_CONNECT_TIMEOUT");
  });
});

describe("changes in the vendor's own UI", () => {
  test("a logout there wins from a login that is only waiting for the wallet's chain", async () => {
    const { page, wallet, become } = setup();
    const wait = hold(wallet.provider, "eth_chainId");
    const login = codeOf(page.login());
    await wait.asked;
    become(null);
    wait.release();
    expect(await login).toBe("E_USER_REJECTED");
    expect(getConnection(page.config).status).toBe("disconnected");
  });

  test("a login there connects the app, and a reload brings it back", async () => {
    const { page, load, wallet, become, session } = setup();
    become(wallet.provider);
    await expect
      .poll(() => getConnection(page.config))
      .toMatchObject({ status: "connected", address: ALICE });

    const reloaded = load();
    await restoreSession(reloaded.config);
    expect(getConnection(reloaded.config)).toMatchObject({ status: "connected", address: ALICE });
    expect(session.login).not.toHaveBeenCalled();
  });

  test("another wallet there replaces the account, and the old one is let go", async () => {
    const { page, wallet, signer, become } = setup();
    await page.login();
    become(signer([BOB]).provider);
    await expect.poll(() => getConnection(page.config).address).toBe(BOB);
    wallet.emitAccountsChanged([ALICE]);
    expect(getConnection(page.config).address).toBe(BOB);
  });

  test("a login there during the check for a session is not lost", async () => {
    const { session, wallet, become, load, page } = setup();
    await page.login();
    // The vendor finds its user while the page is still asking for them, every time it asks.
    session.restore.mockImplementation(async () => {
      become(wallet.provider);
      return wallet.provider;
    });
    const { config } = load();
    await restoreSession(config);
    expect(getConnection(config)).toMatchObject({ status: "connected", address: ALICE });
  });

  test("a logout there during the check for a session wins", async () => {
    const { session, wallet, become, load, page } = setup();
    await page.login();
    session.restore.mockImplementationOnce(async () => {
      become(null);
      return wallet.provider;
    });
    const { config } = load();
    await restoreSession(config);
    expect(config.state.status).toBe("disconnected");
  });

  test("a logout there right after a login wins", async () => {
    const { page, wallet, become } = setup();
    become(wallet.provider);
    become(null);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(page.events).toEqual([]);
    expect(getConnection(page.config).status).toBe("disconnected");
  });

  test("a logout is not news to an app that is not connected", () => {
    const { page, become } = setup();
    become(null);
    expect(page.events).toEqual([]);
  });

  test("leave a wallet that is connected already in place when the vendor's cannot answer", async () => {
    const { page, become } = setup();
    await page.login();
    const broken = mockWallet({ isAuthorized: () => Promise.reject(new Error("Gone.")) });
    become(broken.provider);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(getConnection(page.config)).toMatchObject({ status: "connected", address: ALICE });
  });
});

describe("a connected wallet", () => {
  test("keeps the app up to date about its accounts and chain", async () => {
    const { page, wallet } = setup();
    await page.login();
    wallet.emitAccountsChanged([BOB]);
    wallet.emitChainChanged(base.id);
    expect(getConnection(page.config)).toMatchObject({ address: BOB, chainId: base.id });
    wallet.emitAccountsChanged([]);
    expect(getConnection(page.config).status).toBe("disconnected");
  });

  test("stays connected when it refuses to switch chain", async () => {
    const onSwitchChain = vi.fn(refuse);
    const { page } = setup({ signer: { onSwitchChain } });
    await page.login();
    expect(await codeOf(switchChain(page.config, { chainId: base.id }))).toBe("E_USER_REJECTED");
    expect(getConnection(page.config)).toMatchObject({ status: "connected", chainId: 1 });
  });
});

test("asks the vendor once, however many places check for a session at a time", async () => {
  const { page, session } = setup();
  await Promise.all([page.connector.isAuthorized(), page.connector.isAuthorized()]);
  expect(session.restore).toHaveBeenCalledOnce();
});

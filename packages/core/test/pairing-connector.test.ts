import {
  connect,
  type Connector,
  createConfig,
  createStorage,
  getConnection,
  switchChain,
} from "@wagmi/core";
import { disconnectWallet, normalizeError, restoreSession } from "@cropskit/core";
import { pairingConnector, warmUp } from "@cropskit/core/pairing";
import type { MockWalletOptions } from "@cropskit/testing";
import { runAdapterConformanceSuite } from "@cropskit/testing/conformance";
import { http } from "viem";
import { base, mainnet } from "viem/chains";
import { describe, expect, test } from "vite-plus/test";
import { deferred, hold } from "./hold.ts";
import { PAIRING_URI, phone } from "./pairing-transport.ts";

runAdapterConformanceSuite("pairingConnector", (scenario) => {
  const failOnConnect = Object.assign(new Error("User rejected."), { code: 4001 });
  const { transport, wallet } = phone("auto", scenario === "cancels" ? { failOnConnect } : {});
  return {
    connector: pairingConnector({
      name: "Phone",
      transport:
        scenario === "never-restores"
          ? { ...transport, restore: () => new Promise(() => {}) }
          : transport,
    }),
    promptCount: () => wallet.promptCount(),
    endSession: () => wallet.emitAccountsChanged([]),
  };
});

/** An app with one paired wallet. Each `load` is a page load that shares storage with the last. */
function setup(mode: "auto" | "manual" = "auto", options: MockWalletOptions = {}) {
  const device = phone(mode, options);
  const items = new Map<string, string>();
  /** Runs before the browser writes anything, and can keep it waiting. */
  const disk = { beforeWrite: async (_key: string): Promise<void> => {} };
  const load = () => {
    const config = createConfig({
      chains: [mainnet, base],
      transports: { [mainnet.id]: http(), [base.id]: http() },
      connectors: [pairingConnector({ name: "Phone", transport: device.transport })],
      storage: createStorage({
        storage: {
          getItem: (key) => items.get(key),
          setItem: async (key, value) => {
            await disk.beforeWrite(key);
            items.set(key, value);
          },
          removeItem: (key) => void items.delete(key),
        },
      }),
    });
    const [connector]: readonly Connector[] = config.connectors;
    if (!connector) throw new Error("The app has no connector.");
    const uris: unknown[] = [];
    connector.emitter.on("message", ({ type, data }) => {
      if (type === "display_uri") uris.push(data);
    });
    const login = (chainId?: 1 | 8453) =>
      connect(config, chainId === undefined ? { connector } : { connector, chainId });
    return { config, connector, uris, login };
  };
  return { ...device, items, disk, load, page: load() };
}
const codeOf = (attempt: Promise<unknown>) =>
  attempt.then(
    () => "connected",
    (error: unknown) => normalizeError(error).code,
  );

describe("pairing", () => {
  test("shows each pairing URI, then connects the wallet that used it", async () => {
    const { page, latest } = setup("manual");
    const login = page.login();
    await expect.poll(() => page.uris).toEqual([PAIRING_URI]);
    latest().showUri("wc:refreshed@2");
    expect(page.uris).toEqual([PAIRING_URI, "wc:refreshed@2"]);

    latest().approve();
    await login;
    expect(getConnection(page.config)).toMatchObject({ status: "connected", chainId: 1 });
  });

  test("starts nothing until the user asks", async () => {
    const { page, calls } = setup();
    await expect(page.connector.getProvider()).resolves.toBeUndefined();
    await expect(page.connector.isAuthorized()).resolves.toBe(false);
    await restoreSession(page.config);
    await disconnectWallet(page.config);
    await page.connector.disconnect();
    expect(calls).toEqual([]);
  });

  test("reports an expired code as E_PAIRING_EXPIRED", async () => {
    const { page, latest } = setup("manual");
    const outcome = codeOf(page.login());
    await expect.poll(() => page.uris).toHaveLength(1);
    latest().fail(new DOMException("The code expired.", "TimeoutError"));
    await expect(outcome).resolves.toBe("E_PAIRING_EXPIRED");
  });

  test("keeps what the transport said about an expired code as the cause", async () => {
    const { page, latest } = setup("manual");
    const outcome = page.connector.connect().catch((error: unknown) => error);
    const reason = new DOMException("The relay closed the topic.", "TimeoutError");
    latest().fail(reason);
    const error = await outcome;
    expect(error).toMatchObject({ name: "PairingExpiredError", cause: reason });
    expect(normalizeError(error)).toMatchObject({ code: "E_PAIRING_EXPIRED", cause: error });
  });

  test("disconnecting calls off a pairing that nobody answered, and leaves no session", async () => {
    const { page, latest, calls } = setup("manual");
    const outcome = codeOf(page.login());
    await expect.poll(() => page.uris).toHaveLength(1);

    await page.connector.disconnect();

    await expect(outcome).resolves.toBe("E_PAIRING_CANCELLED");
    expect(latest().signal.aborted).toBe(true);
    latest().showUri("wc:too-late@2");
    latest().approve();
    expect(page.uris).toHaveLength(1);
    await expect(page.connector.isAuthorized()).resolves.toBe(false);
    // This transport hands over the wallet all the same, so the phone has to hear that it is over.
    await expect.poll(() => calls).toEqual(["connect", "disconnect"]);
  });

  test("disconnecting right after the approval still ends it, on the phone too", async () => {
    const { page, transport, wallet, calls, items } = setup();
    const pair = transport.connect.bind(transport);
    let disconnected: Promise<void> | undefined;
    transport.connect = async (options) => {
      const provider = await pair(options);
      // Right behind the answer, before anything can be done with it.
      queueMicrotask(() => (disconnected = page.connector.disconnect()));
      return provider;
    };
    await expect(codeOf(page.connector.connect())).resolves.toBe("E_PAIRING_CANCELLED");
    await disconnected;
    await expect.poll(() => calls).toEqual(["connect", "disconnect"]);
    await expect(wallet.provider.request({ method: "eth_accounts" })).resolves.toEqual([]);
    await expect(page.connector.getProvider()).resolves.toBeUndefined();
    expect([...items.keys()].filter((key) => key.includes("paired"))).toEqual([]);
  });

  test.each(["eth_accounts", "eth_chainId", "the browser's storage"])(
    "disconnecting while it waits for %s after the approval leaves no session",
    async (step) => {
      const { page, wallet, items, disk } = setup();
      const [asked, released] = [deferred(), deferred()];
      disk.beforeWrite = (key) => {
        if (!step.includes("storage") || !key.includes("paired")) return Promise.resolve();
        asked.resolve();
        return released.promise;
      };
      const wait = step.includes("storage")
        ? { asked: asked.promise, release: () => released.resolve() }
        : hold(wallet.provider, step);

      const outcome = codeOf(page.connector.connect());
      await wait.asked;
      await page.connector.disconnect();
      wait.release();

      await expect(outcome).resolves.toBe("E_PAIRING_CANCELLED");
      await new Promise((resolve) => setTimeout(resolve, 10));
      await expect(page.connector.getProvider()).resolves.toBeUndefined();
      expect([...items.keys()].filter((key) => key.includes("paired"))).toEqual([]);
    },
  );

  test("a wallet that leaves while it is being connected is not connected", async () => {
    const { page, wallet, items } = setup();
    const wait = hold(wallet.provider, "eth_chainId");
    const outcome = codeOf(page.login());
    await wait.asked;
    wallet.emitAccountsChanged([]);
    wait.release();
    await expect(outcome).resolves.toBe("E_PAIRING_CANCELLED");
    expect(getConnection(page.config).status).toBe("disconnected");
    await expect.poll(() => [...items.keys()].filter((key) => key.includes("paired"))).toEqual([]);
  });

  test("a second attempt takes over from a first one that was all but connected", async () => {
    const { page, wallet, calls } = setup();
    const wait = hold(wallet.provider, "eth_chainId");
    const first = codeOf(page.connector.connect());
    await wait.asked;
    const second = page.connector.connect();
    wait.release();
    await expect(first).resolves.toBe("E_PAIRING_CANCELLED");
    await expect(second).resolves.toMatchObject({ chainId: 1 });
    await expect(page.connector.getProvider()).resolves.toBeDefined();
    expect(calls.filter((call) => call === "connect")).toHaveLength(2);
  });

  test("a second attempt replaces the first", async () => {
    const { page, latest } = setup("manual");
    const first = codeOf(page.connector.connect());
    const { signal } = latest();
    const second = page.connector.connect();
    await expect(first).resolves.toBe("E_PAIRING_CANCELLED");
    expect(signal.aborted).toBe(true);
    latest().approve();
    await expect(second).resolves.toMatchObject({ chainId: 1 });
  });
});

describe("a paired session", () => {
  test("is not looked for again once the wallet has ended it", async () => {
    const { page, wallet, calls, load } = setup();
    await page.login();
    wallet.emitDisconnect();
    expect(page.config.state.status).toBe("disconnected");
    calls.length = 0;
    await restoreSession(load().config);
    expect(calls).toEqual([]);
  });

  test("is forgotten when it ended while the page was closed", async () => {
    const { page, transport, calls, load } = setup();
    await page.login();
    transport.restore = async () => {
      calls.push("restore");
      return null;
    };
    await expect(load().connector.isAuthorized()).resolves.toBe(false);
    await expect(load().connector.isAuthorized()).resolves.toBe(false);
    expect(calls).toEqual(["connect", "restore"]);
  });

  test("does not come back when a slow restore finishes after the user disconnected", async () => {
    const { page, transport, wallet, load } = setup();
    await page.login();
    let answer: (() => void) | undefined;
    transport.restore = () => new Promise((resolve) => (answer = () => resolve(wallet.provider)));

    const reloaded = load();
    const check = reloaded.connector.isAuthorized();
    await expect.poll(() => answer).toBeDefined();
    await reloaded.connector.disconnect();
    answer?.();

    await expect(check).resolves.toBe(false);
    await expect(reloaded.connector.getProvider()).resolves.toBeUndefined();
  });
});

describe("chains", () => {
  test("connects on the chain the app asked for", async () => {
    const { page } = setup();
    await expect(page.login(base.id)).resolves.toMatchObject({ chainId: base.id });
  });

  test("follows the wallet when it switches", async () => {
    const { page, wallet } = setup();
    await page.login();
    wallet.emitChainChanged(base.id);
    expect(getConnection(page.config).chainId).toBe(base.id);
  });

  test("keeps the connection when the wallet cannot switch while connecting", async () => {
    const { page, wallet } = setup();
    refuse(wallet.provider, "wallet_switchEthereumChain", 4001);
    await expect(page.login(base.id)).resolves.toMatchObject({ chainId: mainnet.id });
  });

  test("offers to add a chain that the wallet does not know", async () => {
    const { page, wallet } = setup();
    await page.login();
    const asked = refuse(wallet.provider, "wallet_switchEthereumChain", 4902, (request) => {
      if (request.method !== "wallet_addEthereumChain") return undefined;
      wallet.emitChainChanged(base.id);
      return Promise.resolve(null);
    });

    await switchChain(page.config, { chainId: base.id });

    expect(getConnection(page.config).chainId).toBe(base.id);
    expect(asked.find(({ method }) => method === "wallet_addEthereumChain")?.params).toEqual([
      {
        chainId: "0x2105",
        chainName: "Base",
        nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
        rpcUrls: ["https://mainnet.base.org"],
        blockExplorerUrls: ["https://basescan.org"],
        iconUrls: undefined,
      },
    ]);
  });

  test("says so when the user declines to switch", async () => {
    const { page, wallet } = setup();
    await page.login();
    refuse(wallet.provider, "wallet_switchEthereumChain", 4001);
    await expect(codeOf(switchChain(page.config, { chainId: base.id }))).resolves.toBe(
      "E_USER_REJECTED",
    );
  });
});

describe("warmUp", () => {
  test("lets the transport get ready, without starting to pair", () => {
    const { page, transport, calls, load } = setup();
    transport.warm = () => void calls.push("warm");
    warmUp(load().connector);
    expect(calls).toEqual(["warm"]);
    expect(page.uris).toEqual([]);
  });

  test("leaves a transport alone that has nothing to prepare", () => {
    const { page, calls } = setup();
    warmUp(page.connector);
    expect(calls).toEqual([]);
  });
});

type Request = { method: string; params?: unknown };

/** Makes a wallet fail one method, and lets a test answer others. Returns what it was asked. */
function refuse(
  provider: object,
  method: string,
  code: number,
  answer: (request: Request) => Promise<unknown> | undefined = () => undefined,
): Request[] {
  const asked: Request[] = [];
  const request: (request: Request) => Promise<unknown> = Reflect.get(provider, "request");
  Reflect.set(provider, "request", async (next: Request) => {
    asked.push(next);
    if (next.method === method) throw Object.assign(new Error("Refused."), { code });
    return answer(next) ?? request(next);
  });
  return asked;
}

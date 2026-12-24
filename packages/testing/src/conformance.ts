import {
  connect,
  type Connector,
  type CreateConnectorFn,
  createConfig,
  createStorage,
  http,
} from "@wagmi/core";
import { disconnectWallet, normalizeError, restoreSession } from "@cropskit/core";
import { mainnet } from "viem/chains";
import { afterEach, describe, expect, onTestFinished, test, vi } from "vitest";

/**
 * What the wallet or vendor behind the adapter does:
 * - `"approves"`: the user completes every login.
 * - `"cancels"`: the user closes or declines every login.
 * - `"never-restores"`: login works, but checking for an existing session never answers.
 */
export type ConformanceScenario = "approves" | "cancels" | "never-restores";

export type ConformanceAdapter = {
  /** The connector exactly as an app would pass it to `createConfig`. */
  connector: CreateConnectorFn;
  /** How many times the wallet or vendor has opened UI. */
  promptCount(): number;
  /** Logs the user out on the wallet's or vendor's side, not through the app. */
  endSession(): void | Promise<void>;
};

/** Everything a page can use to reach the network. Runtimes without one still get the spy. */
const NETWORK = ["fetch", "WebSocket", "XMLHttpRequest", "EventSource"];

/** Puts a spy on `navigator`, which cannot be replaced: its getters only work on the real one. */
function stubBeacon(sendBeacon: (target: unknown) => boolean): void {
  const before = Object.getOwnPropertyDescriptor(navigator, "sendBeacon");
  Object.defineProperty(navigator, "sendBeacon", { value: sendBeacon, configurable: true });
  onTestFinished(() => {
    if (before) Object.defineProperty(navigator, "sendBeacon", before);
    else Reflect.deleteProperty(navigator, "sendBeacon");
  });
}

/** One browser profile with the adapter installed. Each `load` is a page load. */
function createBrowser(adapter: ConformanceAdapter) {
  const items = new Map<string, string>();
  const storage = createStorage({
    storage: {
      getItem: (key) => items.get(key),
      setItem: (key, value) => void items.set(key, value),
      removeItem: (key) => void items.delete(key),
    },
  });
  return function load() {
    const config = createConfig({
      chains: [mainnet],
      transports: { [mainnet.id]: http() },
      connectors: [adapter.connector],
      storage,
    });
    const [connector]: readonly Connector[] = config.connectors;
    if (!connector) throw new Error("wagmi did not register the adapter's connector.");
    return { config, connector, login: () => connect(config, { connector }) };
  };
}

/**
 * Registers Vitest tests for what every wallet adapter must get right. Call it at the top level of
 * a test file. `createAdapter` runs once per test and must return an adapter with no session.
 */
export function runAdapterConformanceSuite(
  name: string,
  createAdapter: (scenario: ConformanceScenario) => ConformanceAdapter,
): void {
  describe(name, () => {
    afterEach(() => void vi.unstubAllGlobals());

    test("logs out for good with a single disconnect", async () => {
      const load = createBrowser(createAdapter("approves"));
      const page = load();
      await page.login();
      expect(page.config.state.status).toBe("connected");

      await expect(disconnectWallet(page.config)).resolves.toEqual({ failures: [] });

      expect(page.config.state.status).toBe("disconnected");
      await expect(page.connector.isAuthorized()).resolves.toBe(false);
      const reloaded = load();
      await restoreSession(reloaded.config);
      expect(reloaded.config.state.status).toBe("disconnected");
    });

    test("restores its session after a reload without opening any UI", async () => {
      const adapter = createAdapter("approves");
      const load = createBrowser(adapter);
      const { accounts } = await load().login();
      const prompts = adapter.promptCount();

      const { config } = load();
      await restoreSession(config);

      expect([...config.state.connections.values()]).toMatchObject([{ accounts }]);
      expect(adapter.promptCount()).toBe(prompts);
    });

    test("reports a cancelled login as E_USER_REJECTED and can be retried", async () => {
      const page = createBrowser(createAdapter("cancels"))();
      for (const attempt of ["first", "second"]) {
        const reason = await page.login().then(() => "connected", normalizeError);
        expect(reason, `the ${attempt} login`).toMatchObject({ code: "E_USER_REJECTED" });
        expect(page.config.state.status).toBe("disconnected");
      }
    });

    test("recovers when its session check never answers", async () => {
      const load = createBrowser(createAdapter("never-restores"));
      await load().login();

      const page = load();
      const { failures } = await restoreSession(page.config, { deadlineMs: 50 });
      expect(failures).toMatchObject([{ error: { code: "E_RECONNECT_TIMEOUT" } }]);
      expect(page.config.state.status).toBe("disconnected");

      await page.login();
      expect(page.config.state.status).toBe("connected");
    });

    test("disconnects the app when the user logs out in the wallet", async () => {
      const adapter = createAdapter("approves");
      const page = createBrowser(adapter)();
      await page.login();

      await adapter.endSession();

      await expect.poll(() => page.config.state.status).toBe("disconnected");
    });

    test("is silent until the user acts", async () => {
      const requests: string[] = [];
      stubBeacon((target) => {
        requests.push(`sendBeacon ${String(target)}`);
        return false;
      });
      for (const api of NETWORK)
        vi.stubGlobal(
          api,
          // A `function`, because three of these are called with `new`.
          vi.fn(function record(target: unknown) {
            requests.push(`${api} ${String(target)}`);
            throw new Error(`${api} was used before the user acted.`);
          }),
        );
      const adapter = createAdapter("approves");

      const { config } = createBrowser(adapter)();
      await restoreSession(config);
      // Gives work that was started but not awaited a moment to show itself.
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(requests).toEqual([]);
      expect(adapter.promptCount()).toBe(0);
    });
  });
}

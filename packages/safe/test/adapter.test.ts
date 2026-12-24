// @vitest-environment jsdom
import { getWalletMeta, normalizeError, orderWallets, restoreSession } from "@cropskit/core";
import { safeWallet } from "@cropskit/safe";
import { runAdapterConformanceSuite } from "@cropskit/testing/conformance";
import { SafeAppProvider } from "@safe-global/safe-apps-provider";
import {
  connect,
  type Connector,
  createConfig,
  createStorage,
  disconnect,
  getConnection,
  sendTransaction,
  switchChain,
} from "@wagmi/core";
import { http } from "viem";
import { base, mainnet } from "viem/chains";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { approve, embed, SAFE, SAFE_TX_HASH } from "./safe-host.ts";

runAdapterConformanceSuite("safeWallet", (scenario) => {
  window.sessionStorage.clear();
  let loads = 0;
  let connector: ReturnType<ReturnType<typeof safeWallet>> | undefined;
  embed(async (message) => {
    if (scenario === "cancels") return { success: false, error: "Permissions rejected" };
    // After the reload, Safe takes longer to answer than the app is willing to wait.
    if (scenario === "never-restores" && loads === 2)
      await new Promise((resolve) => setTimeout(resolve, 300));
    return approve(message);
  });
  return {
    connector(config) {
      loads += 1;
      connector = safeWallet()(config);
      return connector;
    },
    // Safe has the user pick a Safe before it opens the app, so there is nothing left to ask.
    promptCount: () => 0,
    // Safe closes the app when its user leaves. This is the event it would send if it did not.
    async endSession() {
      const provider: unknown = await connector?.getProvider();
      if (provider instanceof SafeAppProvider) provider.emit("disconnect");
    },
  };
});

function open(options?: Parameters<typeof safeWallet>[0], { ssr = false } = {}) {
  const config = createConfig({
    chains: [mainnet, base],
    transports: { [mainnet.id]: http(), [base.id]: http() },
    connectors: [safeWallet(options)],
    storage: createStorage({ storage: window.localStorage }),
    ssr,
  });
  const [connector]: readonly Connector[] = config.connectors;
  if (!connector) throw new Error("The app has no connector.");
  const failure = () => connect(config, { connector }).then(() => undefined, normalizeError);
  return { config, connector, failure };
}
const settled = () => new Promise((resolve) => setTimeout(resolve, 50));

describe("safeWallet", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
  afterEach(() => void vi.unstubAllGlobals());

  test.each([{ ssr: false }, { ssr: true }])(
    "connects by itself when the app is open in Safe (%o)",
    async (options) => {
      embed();
      const { config } = open(undefined, options);
      await restoreSession(config);
      await expect.poll(() => getConnection(config).status).toBe("connected");
      expect(getConnection(config)).toMatchObject({
        address: SAFE.safeAddress,
        chainId: mainnet.id,
      });
    },
  );

  test("never shows up in a picker", () => {
    const { config, connector } = open();
    expect(connector).toMatchObject({ id: "safe", name: "Safe" });
    expect(connector.icon).toMatch(/^data:image\/svg\+xml,/);
    expect(getWalletMeta(connector).listed).toBe(false);
    expect(orderWallets(config)).toEqual([]);
  });

  test("does nothing on a page that is not embedded, and says so when asked to connect", async () => {
    const post = vi.spyOn(window, "postMessage");
    const { config, connector, failure } = open();
    await settled();
    expect(await connector.isAuthorized()).toBe(false);
    expect(config.state.status).toBe("disconnected");
    expect((await failure())?.toJSON().cause).toContain("not open in Safe");
    expect(post).not.toHaveBeenCalled();
    post.mockRestore();
  });

  test("gives up on an embedding site that does not answer", async () => {
    const host = embed(() => undefined);
    const { config, failure } = open({ timeoutMs: 20 });
    await expect.poll(() => host.asked).toEqual(["getSafeInfo"]);
    expect((await failure())?.toJSON().cause).toContain("not open in Safe");
    expect(config.state.status).toBe("disconnected");
  });

  test("waits 1.5 seconds for Safe unless told otherwise", async () => {
    embed(() => undefined);
    const start = performance.now();
    await open().failure();
    expect(performance.now() - start).toBeGreaterThan(1_400);
  });

  test("ignores answers from any site but Safe's own", async () => {
    const host = embed();
    const { failure } = open({ timeoutMs: 50 });
    for (const origin of [
      "https://not-safe.example",
      "https://app.safe.global.evil.example",
      "https://app-safe.global",
      "http://app.safe.global",
    ]) {
      host.origin = origin;
      expect((await failure())?.toJSON().cause, origin).toContain("not open in Safe");
    }
    host.origin = "https://app.safe.global";
    expect(await failure()).toBeUndefined();
  });

  test("accepts a self-hosted Safe that the app allows, in place of Safe's own", async () => {
    const host = embed();
    const { failure } = open({ timeoutMs: 50, allowedDomains: [/^https:\/\/safe\.dao\.example$/] });
    expect((await failure())?.toJSON().cause).toContain("not open in Safe");
    host.origin = "https://safe.dao.example";
    expect(await failure()).toBeUndefined();
  });

  test("stays disconnected on a reload until the user connects again", async () => {
    embed();
    const first = open();
    await expect.poll(() => first.config.state.status).toBe("connected");
    await disconnect(first.config);

    const second = open();
    await restoreSession(second.config);
    await settled();
    expect(second.config.state.status).toBe("disconnected");

    expect(await second.failure()).toBeUndefined();
    const third = open();
    await expect.poll(() => third.config.state.status).toBe("connected");
  });

  test("works when the browser blocks storage in embedded pages", async () => {
    embed();
    vi.stubGlobal("sessionStorage", {
      getItem: () => {
        throw new DOMException("Blocked.", "SecurityError");
      },
    });
    const { config, connector } = open();
    await expect.poll(() => config.state.status).toBe("connected");
    await disconnect(config);
    expect(await connector.isAuthorized()).toBe(false);
  });

  test("keeps the session when asked for a chain that the Safe is not on", async () => {
    embed();
    const { config } = open();
    await expect.poll(() => config.state.status).toBe("connected");

    const failure = await switchChain(config, { chainId: base.id }).then(
      () => undefined,
      normalizeError,
    );

    expect(failure?.toJSON().cause).toContain("A Safe stays on its own chain");
    expect(getConnection(config)).toMatchObject({
      status: "connected",
      address: SAFE.safeAddress,
      chainId: mainnet.id,
    });
    await expect(switchChain(config, { chainId: mainnet.id })).resolves.toMatchObject({ id: 1 });
  });

  test("proposes transactions to the Safe", async () => {
    const host = embed();
    const { config } = open();
    await expect.poll(() => config.state.status).toBe("connected");
    const hash = await sendTransaction(config, { to: SAFE.safeAddress, gas: null });
    expect(hash).toBe(SAFE_TX_HASH);
    expect(host.asked).toContain("sendTransactions");
  });
});

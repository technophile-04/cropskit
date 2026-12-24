// @vitest-environment jsdom
import { getWalletMeta, normalizeError } from "@cropskit/core";
import { dynamicAdapter } from "@cropskit/dynamic";
import { runAdapterConformanceSuite } from "@cropskit/testing/conformance";
import {
  connect,
  type Connector,
  createConfig,
  createStorage,
  getConnection,
  switchChain,
} from "@wagmi/core";
import { createRoot } from "react-dom/client";
import { http } from "viem";
import { base, mainnet, sepolia } from "viem/chains";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { ALICE, BOB, dynamic, embeddedWallet } from "./dynamic-sdk.ts";

vi.mock("@dynamic-labs/sdk-react-core", () => import("./dynamic-sdk.ts"));

let closePage = () => {};
/** Opens a new page of an app that has the adapter, and closes the one before it. */
function openPage(options?: Parameters<typeof dynamicAdapter>[0]) {
  closePage();
  const { connector, Provider } = dynamicAdapter(options);
  const root = createRoot(document.createElement("div"));
  root.render(<Provider>An app</Provider>);
  closePage = () => root.unmount();
  return connector;
}

runAdapterConformanceSuite("dynamicAdapter", (scenario) => {
  dynamic.reset();
  if (scenario === "cancels") dynamic.onOpen.mockImplementation(() => dynamic.cancel());
  let loads = 0;
  return {
    connector: (config) => {
      loads += 1;
      if (scenario === "never-restores" && loads === 2) {
        // After the reload, Dynamic takes longer to load than the app is willing to wait.
        dynamic.update({ sdkHasLoaded: false });
        setTimeout(() => dynamic.update({ sdkHasLoaded: true }), 300);
      }
      return openPage()(config);
    },
    promptCount: () => dynamic.onOpen.mock.calls.length,
    endSession: () => dynamic.logOut(),
  };
});

function setup(options?: Parameters<typeof dynamicAdapter>[0]) {
  const config = createConfig({
    chains: [mainnet, base, sepolia],
    transports: { [mainnet.id]: http(), [base.id]: http(), [sepolia.id]: http() },
    connectors: [openPage(options)],
    storage: createStorage({ storage: window.localStorage }),
  });
  const [connector]: readonly Connector[] = config.connectors;
  if (!connector) throw new Error("The app has no connector.");
  const login = () => connect(config, { connector });
  const failure = () => login().then(() => undefined, normalizeError);
  return { config, connector, login, failure };
}

describe("dynamicAdapter", () => {
  beforeEach(() => {
    dynamic.reset();
    window.localStorage.clear();
  });
  afterEach(() => void vi.useRealTimers());

  test("is a social wallet that opens a window of its own", () => {
    const { connector } = setup();
    expect(connector).toMatchObject({ id: "dynamic", name: "Dynamic" });
    expect(connector.icon).toMatch(/^data:image\/svg\+xml,/);
    expect(getWalletMeta(connector)).toMatchObject({ presents: "external", group: "social" });
    const named = setup({ name: "Email or social", icon: "/mail.svg" }).connector;
    expect(named).toMatchObject({ id: "dynamic", name: "Email or social", icon: "/mail.svg" });
  });

  test("switches chain with a new client, and only to one that Dynamic supports", async () => {
    const { config, login } = setup();
    await login();
    await switchChain(config, { chainId: base.id });
    expect(getConnection(config).chainId).toBe(base.id);

    await expect(switchChain(config, { chainId: sepolia.id })).rejects.toThrow("Dynamic dashboard");
    expect(getConnection(config).status).toBe("connected");
    // It went back to its first chain, and the app must not be told otherwise.
    await expect.poll(() => getConnection(config).chainId).toBe(mainnet.id);
  });

  test("follows the wallet and network that the user picks in Dynamic's own UI", async () => {
    const { config, login } = setup();
    await login();
    dynamic.update({ loadingNetwork: true });
    dynamic.update({ loadingNetwork: false, network: base.id });
    await expect.poll(() => getConnection(config).chainId).toBe(base.id);
    dynamic.update({ primaryWallet: BOB });
    await expect.poll(() => getConnection(config).address).toBe(BOB.address);
  });

  test("does not count a wallet as connected before its user has signed in", async () => {
    const { config, login } = setup();
    dynamic.onOpen.mockImplementation(() => {
      dynamic.update({ primaryWallet: ALICE });
      setTimeout(() => dynamic.logIn(BOB), 20);
    });
    await login();
    expect(getConnection(config).address).toBe(BOB.address);

    dynamic.reset();
    const { login: connectOnly } = setup();
    dynamic.onOpen.mockImplementation(() => dynamic.update({ primaryWallet: ALICE }));
    dynamic.update({ authMode: "connect-only" });
    await expect(connectOnly()).resolves.toMatchObject({ accounts: [ALICE.address] });
  });

  test("explains a login that leads to no Ethereum wallet", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { failure } = setup();
    dynamic.onOpen.mockImplementation(() =>
      dynamic.logIn(embeddedWallet("0x000000000000000000000000000000000000dEaD", "SOL")),
    );
    const first = failure();
    await vi.advanceTimersByTimeAsync(6_000);
    expect((await first)?.toJSON().cause).toContain("Dynamic dashboard");
    expect((await failure())?.toJSON().cause).toContain("Dynamic dashboard");
    expect(dynamic.onOpen).toHaveBeenCalledOnce();
  });

  test("a window that was closed does not end the login after it", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { failure } = setup();
    dynamic.onOpen.mockImplementationOnce(() => dynamic.cancel());
    expect(await failure()).toMatchObject({ code: "E_USER_REJECTED" });

    dynamic.onOpen.mockImplementationOnce(() => {});
    const second = failure();
    await vi.advanceTimersByTimeAsync(6_000);
    dynamic.logIn(ALICE);
    expect(await second).toBeUndefined();
  });
});

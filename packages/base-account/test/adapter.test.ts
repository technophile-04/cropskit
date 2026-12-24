// @vitest-environment jsdom
import { baseAccountWallet } from "@cropskit/base-account";
import { getWalletMeta, normalizeError, restoreSession } from "@cropskit/core";
import { runAdapterConformanceSuite } from "@cropskit/testing/conformance";
import {
  connect,
  type Connector,
  createConfig,
  createStorage,
  disconnect,
  getConnection,
  reconnect,
  switchChain,
} from "@wagmi/core";
import { http } from "viem";
import { base, mainnet } from "viem/chains";
import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { baseAccount, closeWindow } from "./base-account-sdk.ts";

vi.mock("@base-org/account", () => import("./base-account-sdk.ts"));

const ALICE = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const signInWithEthereum = { nonce: "abc12345", chainId: "0x1" } as const;
const SIGNED = {
  message: expect.stringContaining("Nonce: abc12345"),
  signature: expect.stringMatching(/^0x/),
};

runAdapterConformanceSuite("baseAccountWallet", (scenario) => {
  baseAccount.reset();
  if (scenario === "cancels") baseAccount.onOpen.mockImplementation(closeWindow);
  let loads = 0;
  return {
    connector(config) {
      loads += 1;
      const connector = baseAccountWallet()(config);
      if (scenario === "never-restores" && loads === 2) {
        // After the reload, the SDK takes longer to load than the app is willing to wait.
        const { isAuthorized } = connector;
        connector.isAuthorized = async () => {
          await new Promise((resolve) => setTimeout(resolve, 300));
          return isAuthorized();
        };
      }
      return connector;
    },
    promptCount: () => baseAccount.onOpen.mock.calls.length,
    endSession: () => void baseAccount.end(),
  };
});

function open(options?: Parameters<typeof baseAccountWallet>[0]) {
  const config = createConfig({
    chains: [mainnet, base],
    transports: { [mainnet.id]: http(), [base.id]: http() },
    connectors: [baseAccountWallet(options)],
    storage: createStorage({ storage: window.localStorage }),
  });
  const [connector]: readonly Connector[] = config.connectors;
  if (!connector) throw new Error("The app has no connector.");
  return { config, connector, login: () => connect(config, { connector }) };
}

describe("baseAccountWallet", () => {
  beforeEach(() => {
    baseAccount.reset();
    window.localStorage.clear();
  });

  test("is a wallet that opens a window of its own", () => {
    const { connector } = open();
    expect(connector).toMatchObject({ id: "baseAccount", name: "Base Account" });
    expect(connector.icon).toMatch(/^data:image\/svg\+xml,/);
    expect(getWalletMeta(connector)).toMatchObject({ presents: "external", listed: true });
  });

  test("never loads the SDK for a visitor who has not connected", async () => {
    const { config, connector } = open();
    await restoreSession(config);
    // Unlike `restoreSession`, this asks every wallet.
    await reconnect(config);
    await connector.disconnect();
    expect(baseAccount.created).toEqual([]);
  });

  test("turns telemetry off unless the app turns it on", async () => {
    await open({ appName: "My app" }).login();
    await open({ preference: { walletUrl: "https://keys.example" } }).connector.connect();
    await open({ preference: JSON.parse("{}") }).connector.connect();
    await open({ preference: { telemetry: true } }).connector.connect();
    expect(baseAccount.created).toMatchObject([
      { appName: "My app", appChainIds: [1, 8453], preference: { telemetry: false } },
      { preference: { telemetry: false, walletUrl: "https://keys.example" } },
      { preference: { telemetry: false } },
      { preference: { telemetry: true } },
    ]);
  });

  test("asks for the app's chains, the wanted one first", async () => {
    const { config, connector } = open();
    await connect(config, { connector, chainId: base.id });
    expect(baseAccount.onOpen).toHaveBeenCalledExactlyOnceWith({
      version: "1",
      capabilities: {},
      chainIds: ["0x2105", "0x1"],
    });
    expect(getConnection(config).chainId).toBe(base.id);
    await switchChain(config, { chainId: mainnet.id });
    expect(getConnection(config).chainId).toBe(mainnet.id);
  });

  test("signs the user in while connecting, and hands over the signature", async () => {
    const { config, connector } = open();
    // `wagmi` does not know `capabilities`, so it has to come in a variable.
    const options = { connector, capabilities: { signInWithEthereum }, withCapabilities: true };
    const { accounts } = await connect(config, options);
    expect(baseAccount.onOpen).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ capabilities: { signInWithEthereum } }),
    );
    expect(accounts).toEqual([{ address: ALICE, capabilities: { signInWithEthereum: SIGNED } }]);
  });

  test("signs in a user whose account is open already", async () => {
    await open().login();
    const { connector } = open();
    expect(await connector.isAuthorized()).toBe(true);
    const options = { capabilities: { signInWithEthereum }, withCapabilities: true };
    expect(await connector.connect(options)).toMatchObject({
      accounts: [{ capabilities: { signInWithEthereum: SIGNED } }],
    });
    expect(baseAccount.onOpen).toHaveBeenCalledTimes(2);
  });

  test("does not hand an old signature to a later connection", async () => {
    const { connector } = open();
    const options = { capabilities: { signInWithEthereum }, withCapabilities: false };
    await connector.connect(options);
    expect(await connector.connect({ withCapabilities: true })).toMatchObject({
      accounts: [{ address: ALICE, capabilities: {} }],
    });
  });

  test("ends the session in Base Account too, also right after a reload", async () => {
    await open().login();
    const { config, connector } = open();
    await disconnect(config, { connector });
    expect(baseAccount.account).toBeUndefined();
    expect(await connector.isAuthorized()).toBe(false);
  });

  test("can be retried after its window did not open", async () => {
    const { login } = open();
    baseAccount.onOpen.mockRejectedValueOnce(new Error("Popup blocked"));
    expect(normalizeError(await login().catch((error: unknown) => error)).toJSON().cause).toContain(
      "Popup blocked",
    );
    await expect(login()).resolves.toMatchObject({ accounts: [ALICE] });
  });
});

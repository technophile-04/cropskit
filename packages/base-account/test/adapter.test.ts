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

const signedWith = (nonce: string) => {
  const message = expect.stringContaining(`Nonce: ${nonce}`);
  return { accounts: [{ capabilities: { signInWithEthereum: { message } } }] };
};

runAdapterConformanceSuite("baseAccountWallet", (scenario) => {
  baseAccount.reset();
  if (scenario === "cancels") baseAccount.onOpen.mockImplementation(closeWindow);
  if (scenario === "never-restores")
    baseAccount.onCheck.mockImplementation(async () => {
      // The first check after a reload takes longer than the app is willing to wait.
      if (baseAccount.created.length < 2) return;
      baseAccount.onCheck.mockReset();
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
  return {
    connector: baseAccountWallet(),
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

  test("keeps telemetry off, whatever the app passes", async () => {
    await open({ appName: "My app" }).login();
    await open({ preference: { walletUrl: "https://keys.example" } }).connector.connect();
    await open({ preference: JSON.parse('{ "telemetry": true }') }).connector.connect();
    expect(baseAccount.created).toMatchObject([
      { appName: "My app", appChainIds: [1, 8453], preference: { telemetry: false } },
      { preference: { telemetry: false, walletUrl: "https://keys.example" } },
      { preference: { telemetry: false } },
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

  test("gives each of two overlapping sign-ins its own nonce, chain and signature", async () => {
    const { connector } = open();
    const windows: (() => void)[] = [];
    baseAccount.onOpen.mockImplementation(() => new Promise<void>((done) => windows.push(done)));
    const signIn = (nonce: string, chainId: number) => {
      const capabilities = { signInWithEthereum: { nonce, chainId: "0x1" } };
      const options = { chainId, withCapabilities: true, capabilities };
      return connector.connect(options);
    };
    const [first, second] = [signIn("first123", mainnet.id), signIn("second12", base.id)];
    await vi.waitFor(() => expect(windows).toHaveLength(2));
    expect(baseAccount.onOpen.mock.calls).toMatchObject([
      [
        {
          capabilities: { signInWithEthereum: { nonce: "first123" } },
          chainIds: ["0x1", "0x2105"],
        },
      ],
      [
        {
          capabilities: { signInWithEthereum: { nonce: "second12" } },
          chainIds: ["0x2105", "0x1"],
        },
      ],
    ]);

    // Answered in the other order, so that nothing depends on who was last.
    for (const close of windows.toReversed()) close();
    await expect(first).resolves.toMatchObject(signedWith("first123"));
    await expect(second).resolves.toMatchObject(signedWith("second12"));
  });

  test("stays connected when a connected user declines to sign in", async () => {
    const { config, connector, login } = open();
    await login();
    baseAccount.onOpen.mockImplementation(closeWindow);
    const options = { capabilities: { signInWithEthereum }, withCapabilities: true };
    const error = await connector.connect(options).catch(normalizeError);
    expect(error).toMatchObject({ code: "E_USER_REJECTED" });
    expect(getConnection(config).status).toBe("connected");
    await expect(connector.getAccounts()).resolves.toEqual([ALICE]);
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

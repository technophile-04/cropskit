// @vitest-environment jsdom
import { getWalletMeta, normalizeError } from "@cropskit/core";
import { privyAdapter } from "@cropskit/privy";
import { runAdapterConformanceSuite } from "@cropskit/testing/conformance";
import {
  connect,
  type Connector,
  createConfig,
  createStorage,
  disconnect,
  getConnection,
  switchChain,
} from "@wagmi/core";
import { createRoot } from "react-dom/client";
import { http } from "viem";
import { base, mainnet } from "viem/chains";
import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { EMBEDDED, EXTENSION, privy } from "./privy-sdk.ts";

vi.mock("@privy-io/react-auth", () => import("./privy-sdk.ts"));

let closePage = () => {};
/** Opens a new page of an app that has the adapter, and closes the one before it. */
function openPage(options?: Parameters<typeof privyAdapter>[0]) {
  closePage();
  const { connector, Provider } = privyAdapter(options);
  const root = createRoot(document.createElement("div"));
  root.render(<Provider>An app</Provider>);
  closePage = () => root.unmount();
  return connector;
}

runAdapterConformanceSuite("privyAdapter", (scenario) => {
  privy.reset();
  if (scenario === "cancels")
    privy.onLogin.mockImplementation(() => privy.failLogin("exited_auth_flow"));
  let loads = 0;
  return {
    connector: (config) => {
      loads += 1;
      if (scenario === "never-restores" && loads === 2) {
        // After the reload, Privy takes longer to load than the app is willing to wait.
        privy.update({ ready: false });
        setTimeout(() => privy.update({ ready: true }), 300);
      }
      return openPage()(config);
    },
    promptCount: () => privy.onLogin.mock.calls.length,
    endSession: () => privy.logOut(),
  };
});

function setup(options?: Parameters<typeof privyAdapter>[0]) {
  const config = createConfig({
    chains: [mainnet, base],
    transports: { [mainnet.id]: http(), [base.id]: http() },
    connectors: [openPage(options)],
    storage: createStorage({ storage: window.localStorage }),
  });
  const [connector]: readonly Connector[] = config.connectors;
  if (!connector) throw new Error("The app has no connector.");
  const login = () => connect(config, { connector });
  const failure = () => login().then(() => undefined, normalizeError);
  return { config, connector, login, failure };
}

describe("privyAdapter", () => {
  beforeEach(() => {
    privy.reset();
    window.localStorage.clear();
  });

  test("is a social wallet that opens a window of its own", () => {
    const { connector } = setup();
    expect(connector).toMatchObject({ id: "privy", name: "Privy" });
    expect(connector.icon).toMatch(/^data:image\/svg\+xml,/);
    expect(getWalletMeta(connector)).toMatchObject({ presents: "external", group: "social" });
    const named = setup({ name: "Email or social", icon: "/mail.svg" }).connector;
    expect(named).toMatchObject({ id: "privy", name: "Email or social", icon: "/mail.svg" });
  });

  test("follows a switch of chain on both sides, though Privy's providers do not", async () => {
    const { config, login } = setup();
    await login();
    await switchChain(config, { chainId: base.id });
    expect(getConnection(config).chainId).toBe(base.id);

    // The app uses Privy's own `wallet.switchChain`.
    privy.update({ chains: { [EMBEDDED.address]: mainnet.id } });
    await expect.poll(() => getConnection(config).chainId).toBe(mainnet.id);
  });

  test("tells Privy's own hooks about the chain", async () => {
    const { config, connector, login } = setup();
    await login();
    await switchChain(config, { chainId: base.id });
    await disconnect(config);
    privy.logIn(EMBEDDED);
    await expect.poll(() => getConnection(config).status).toBe("connected");
    expect(await connector.getChainId()).toBe(base.id);
  });

  test("ignores a browser wallet that is not the user's", async () => {
    const { config, login } = setup();
    privy.onLogin.mockImplementation(() => {
      privy.logIn(EMBEDDED);
      privy.update({ reachable: [EXTENSION, EMBEDDED] });
    });
    privy.update({ reachable: [EXTENSION] });
    await login();
    expect(getConnection(config).address).toBe(EMBEDDED.address);
  });

  test("waits for the embedded wallet of a user who is logged in", async () => {
    privy.update({ accounts: [EMBEDDED] });
    const { config, login } = setup();
    setTimeout(() => privy.update({ reachable: [EMBEDDED] }), 20);
    await login();
    expect(privy.onLogin).not.toHaveBeenCalled();
    expect(getConnection(config).address).toBe(EMBEDDED.address);
  });

  test("asks a user whose browser wallet is locked to open it", async () => {
    privy.update({ accounts: [EXTENSION] });
    const { config, login, failure } = setup();
    privy.onConnectWallet.mockImplementationOnce(() => privy.failConnectWallet("exited_auth_flow"));
    expect(await failure()).toMatchObject({ code: "E_USER_REJECTED" });

    privy.onConnectWallet.mockImplementationOnce(() => privy.update({ reachable: [EXTENSION] }));
    await login();
    expect(privy.onLogin).not.toHaveBeenCalled();
    expect(getConnection(config).address).toBe(EXTENSION.address);
  });

  test("says so when the user opens another wallet than the one they linked", async () => {
    privy.update({ accounts: [EXTENSION] });
    const { config, login, failure } = setup();
    privy.onConnectWallet.mockImplementationOnce(() =>
      privy.pickWallet({
        address: "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
        client: "browser",
      }),
    );
    expect((await failure())?.toJSON().cause).toContain("not linked");

    privy.onConnectWallet.mockImplementationOnce(() => privy.pickWallet(EXTENSION));
    await login();
    expect(getConnection(config).address).toBe(EXTENSION.address);
  });

  test("explains a login that leads to no wallet", async () => {
    const { failure } = setup();
    privy.onLogin.mockImplementation(() => privy.logIn());
    for (const attempt of ["first", "second"])
      expect((await failure())?.toJSON().cause, attempt).toContain("createOnLogin");
  });

  test("passes on any other problem that Privy reports", async () => {
    const { failure } = setup();
    privy.onLogin.mockImplementation(() => privy.failLogin("invalid_credentials"));
    expect((await failure())?.toJSON().cause).toContain("invalid_credentials");
  });
});

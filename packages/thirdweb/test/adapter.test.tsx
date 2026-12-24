// @vitest-environment jsdom
import { getWalletMeta, normalizeError } from "@cropskit/core";
import { runAdapterConformanceSuite } from "@cropskit/testing/conformance";
import { thirdwebAdapter } from "@cropskit/thirdweb";
import {
  connect,
  type Connector,
  createConfig,
  createStorage,
  getConnection,
  sendTransaction,
  signMessage,
  switchChain,
} from "@wagmi/core";
import { createRoot } from "react-dom/client";
import { http } from "viem";
import { base, mainnet } from "viem/chains";
import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { createWallet, thirdweb } from "./thirdweb-sdk.ts";

vi.mock("thirdweb/react", () => import("./thirdweb-sdk.ts"));

const BOB = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";
const client = { clientId: "client", secretKey: undefined };

let closePage = () => {};
/** Opens a new page of an app that has the adapter, and closes the one before it. */
function openPage(options?: Partial<Parameters<typeof thirdwebAdapter>[0]>) {
  closePage();
  thirdweb.reload();
  const { connector, Provider } = thirdwebAdapter({ client, ...options });
  const root = createRoot(document.createElement("div"));
  root.render(<Provider>An app</Provider>);
  closePage = () => root.unmount();
  return connector;
}

runAdapterConformanceSuite("thirdwebAdapter", (scenario) => {
  thirdweb.reset();
  // oxlint-disable-next-line prefer-promise-reject-errors -- thirdweb rejects with nothing.
  if (scenario === "cancels") thirdweb.onOpen.mockImplementation(() => Promise.reject());
  let loads = 0;
  return {
    connector: (config) => {
      loads += 1;
      if (scenario === "never-restores" && loads === 2)
        // After the reload, thirdweb takes longer to answer than the app is willing to wait.
        thirdweb.onAutoConnect.mockImplementation(
          () => void setTimeout(() => thirdweb.autoConnect(), 300),
        );
      return openPage()(config);
    },
    promptCount: () => thirdweb.onOpen.mock.calls.length,
    endSession: () => thirdweb.wallet()?.disconnect(),
  };
});

function setup(options?: Partial<Parameters<typeof thirdwebAdapter>[0]>) {
  const config = createConfig({
    chains: [mainnet, base],
    transports: { [mainnet.id]: http(), [base.id]: http() },
    connectors: [openPage(options)],
    storage: createStorage({ storage: window.localStorage }),
  });
  const [connector]: readonly Connector[] = config.connectors;
  if (!connector) throw new Error("The app has no connector.");
  return { config, connector, login: () => connect(config, { connector }) };
}

describe("thirdwebAdapter", () => {
  beforeEach(() => {
    thirdweb.reset();
    window.localStorage.clear();
  });

  test("is a social wallet that opens a window of its own", () => {
    const { connector } = setup();
    expect(connector).toMatchObject({ id: "thirdweb", name: "thirdweb" });
    expect(connector.icon).toMatch(/^data:image\/svg\+xml,/);
    expect(getWalletMeta(connector)).toMatchObject({ presents: "external", group: "social" });
    const named = setup({ name: "Email or social", icon: "/mail.svg" }).connector;
    expect(named).toMatchObject({ id: "thirdweb", name: "Email or social", icon: "/mail.svg" });
  });

  test("logs in and restores with the same wallets and account abstraction", async () => {
    const settings = { wallets: [], accountAbstraction: { sponsorGas: true } };
    const { login } = setup({ connect: { ...settings, theme: "light" } });
    await login();
    expect(thirdweb.onOpen).toHaveBeenCalledWith({ client, ...settings, theme: "light" });
    expect(thirdweb.onAutoConnect).toHaveBeenCalledWith({ client, ...settings });
  });

  test("passes on a login that failed for a reason", async () => {
    thirdweb.onOpen.mockRejectedValue(new Error("Unknown client id."));
    const error = await setup().login().catch(normalizeError);
    expect(error).toMatchObject({ code: "E_INTERNAL" });
  });

  test("reports chains the way EIP-1193 does, whoever switches", async () => {
    const { config, connector, login } = setup();
    await login();
    await switchChain(config, { chainId: base.id });
    expect(getConnection(config).chainId).toBe(base.id);
    await thirdweb.wallet()?.switchChain({ id: mainnet.id });
    expect(getConnection(config).chainId).toBe(mainnet.id);
    expect(await connector.getChainId()).toBe(mainnet.id);
  });

  test("sends on the chain it just switched to, with amounts as numbers", async () => {
    const { config, login } = setup();
    await login();
    await switchChain(config, { chainId: base.id });
    await sendTransaction(config, {
      to: BOB,
      value: 5n,
      gas: 21_000n,
      nonce: 3,
      maxFeePerGas: 10n,
      maxPriorityFeePerGas: 1n,
    });
    expect(thirdweb.wallet()?.sent.mock.calls[0]?.[0]).toMatchObject({
      chainId: base.id,
      to: BOB,
      value: 5n,
      gas: 21_000n,
      nonce: 3,
      maxFeePerGas: 10n,
    });
    expect(await signMessage(config, { message: "gm" })).toBe("0xsigned");
  });

  test("follows the wallet that the user picks in thirdweb's own UI", async () => {
    const { config, login } = setup();
    await login();
    thirdweb.setActive(createWallet(BOB));
    await expect.poll(() => getConnection(config).address).toBe(BOB);
  });
});

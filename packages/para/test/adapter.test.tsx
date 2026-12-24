// @vitest-environment jsdom
import { getWalletMeta, normalizeError } from "@cropskit/core";
import { paraAdapter } from "@cropskit/para";
import { runAdapterConformanceSuite } from "@cropskit/testing/conformance";
import {
  connect,
  type Connector,
  createConfig,
  createStorage,
  getConnection,
  signMessage,
  switchChain,
} from "@wagmi/core";
import { createRoot } from "react-dom/client";
import { http, verifyMessage } from "viem";
import { base, mainnet } from "viem/chains";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { ALICE, BOB, para } from "./para-sdk.ts";

vi.mock("@getpara/react-sdk", () => import("./para-sdk.ts"));
vi.mock("@getpara/react-sdk/evm/actions", () => import("./para-sdk.ts"));

let closePage = () => {};
/** Opens a new page of an app that has the adapter, and closes the one before it. */
function openPage(options?: Parameters<typeof paraAdapter>[0]) {
  closePage();
  const { connector, Provider } = paraAdapter(options);
  const root = createRoot(document.createElement("div"));
  root.render(<Provider>An app</Provider>);
  closePage = () => root.unmount();
  return connector;
}

runAdapterConformanceSuite("paraAdapter", (scenario) => {
  para.reset();
  if (scenario === "cancels") para.onOpen.mockImplementation(() => para.close());
  let loads = 0;
  return {
    connector: (config) => {
      loads += 1;
      if (scenario === "never-restores" && loads === 2) {
        // After the reload, Para takes longer to load than the app is willing to wait.
        para.update({ isReady: false });
        setTimeout(() => para.update({ isReady: true }), 300);
      }
      return openPage()(config);
    },
    promptCount: () => para.onOpen.mock.calls.length,
    endSession: () => para.logOut(),
  };
});

function setup(options?: Parameters<typeof paraAdapter>[0]) {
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

describe("paraAdapter", () => {
  beforeEach(() => {
    para.reset();
    window.localStorage.clear();
  });
  afterEach(() => void vi.useRealTimers());

  test("is a social wallet that opens a window of its own", () => {
    const { connector } = setup();
    expect(connector).toMatchObject({ id: "para", name: "Para" });
    expect(connector.icon).toMatch(/^data:image\/svg\+xml,/);
    expect(getWalletMeta(connector)).toMatchObject({ presents: "external", group: "social" });
    const named = setup({ name: "Email or social", icon: "/mail.svg" }).connector;
    expect(named).toMatchObject({ id: "para", name: "Email or social", icon: "/mail.svg" });
  });

  test("signs with the user's wallet, on any chain of the app", async () => {
    const { config, login } = setup();
    const { accounts } = await login();
    await switchChain(config, { chainId: base.id });
    expect(getConnection(config).chainId).toBe(base.id);
    const signature = await signMessage(config, { message: "gm" });
    expect(await verifyMessage({ address: accounts[0], message: "gm", signature })).toBe(true);
  });

  test("uses an Ethereum wallet, whichever one is selected in Para", async () => {
    const { config, login } = setup();
    const solana = { type: "SOLANA", address: "So11111111111111111111111111111111111111112" };
    para.onOpen.mockImplementation(() => para.logIn(solana, ALICE, BOB));
    await login();
    expect(getConnection(config).address).toBe(ALICE?.address);
    para.update({ selected: BOB });
    await expect.poll(() => getConnection(config).address).toBe(BOB?.address);
  });

  test("waits for a wallet that is ready only after the window has closed", async () => {
    const { login } = setup();
    para.onOpen.mockImplementation(() => {
      para.logIn();
      setTimeout(() => para.logIn(ALICE), 50);
    });
    await expect(login()).resolves.toMatchObject({ accounts: [ALICE?.address] });
  });

  test("explains a login that leads to no wallet it can use", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { failure } = setup();
    para.onOpen.mockImplementation(() =>
      para.logIn({ type: "EVM", address: `0x${"1".repeat(40)}`, isExternal: true }),
    );
    const first = failure();
    await vi.advanceTimersByTimeAsync(6_000);
    expect((await first)?.toJSON().cause).toContain("Para developer portal");
    expect((await failure())?.toJSON().cause).toContain("Para developer portal");
    expect(para.onOpen).toHaveBeenCalledOnce();
  });

  test("ends the login when Para cannot say whether the user finished it", async () => {
    const { failure, login } = setup();
    para.onOpen.mockImplementationOnce(() => para.close());
    para.onCheck.mockRejectedValueOnce(new Error("Para is unreachable."));
    expect((await failure())?.toJSON().cause).toContain("Para is unreachable.");
    await expect(login()).resolves.toMatchObject({ accounts: [ALICE?.address] });
  });

  test.each([
    ["says that the user gave up", false],
    ["starts waiting for a wallet", true],
  ])("a check left over from an earlier login that %s cannot end this one", async (_, answer) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { connector, login } = setup();
    let say: ((isLoggedIn: boolean) => void) | undefined;
    para.onCheck.mockReturnValueOnce(
      new Promise((resolve) => {
        say = resolve;
      }),
    );
    para.onOpen.mockImplementationOnce(() => para.close());
    const first = connector.connect().catch(() => "ended");
    await vi.waitFor(() => expect(para.onCheck).toHaveBeenCalledOnce());

    // The user is still at it when the answer about their first try comes in.
    para.onOpen.mockImplementation(() => {});
    const second = login();
    await vi.waitFor(() => expect(para.onOpen).toHaveBeenCalledTimes(2));
    say?.(answer);
    await vi.advanceTimersByTimeAsync(6_000);
    para.logIn(ALICE);
    await expect(second).resolves.toMatchObject({ accounts: [ALICE?.address] });
    await first;
  });

  test("passes on what went wrong inside Para", async () => {
    const { failure } = setup();
    para.onOpen.mockImplementation(() => para.update({ error: new Error("Bad API key.") }));
    expect((await failure())?.toJSON().cause).toContain("Bad API key.");
  });
});

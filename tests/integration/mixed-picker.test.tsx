// @vitest-environment jsdom
import { baseAccountWallet } from "@cropskit/base-account";
import { disconnectWallet, orderWallets } from "@cropskit/core";
import { dynamicAdapter } from "@cropskit/dynamic";
import { paraAdapter } from "@cropskit/para";
import { privyAdapter } from "@cropskit/privy";
import { CropsKitSession, useWallet } from "@cropskit/react";
import { safeWallet } from "@cropskit/safe";
import { mockWallet } from "@cropskit/testing";
import { thirdwebAdapter } from "@cropskit/thirdweb";
import { ConnectModal } from "@cropskit/ui";
import { walletConnectWallet } from "@cropskit/walletconnect";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from "vite-plus/test";
import { connect, createConfig, getConnection } from "@wagmi/core";
import { http, useConnection } from "wagmi";
import { base, mainnet } from "wagmi/chains";
import { baseAccount } from "../../packages/base-account/test/base-account-sdk.ts";
import { ALICE as DYNAMIC_ALICE, dynamic } from "../../packages/dynamic/test/dynamic-sdk.ts";
import { para } from "../../packages/para/test/para-sdk.ts";
import { EMBEDDED, privy } from "../../packages/privy/test/privy-sdk.ts";
import { embed } from "../../packages/safe/test/safe-host.ts";
import { thirdweb } from "../../packages/thirdweb/test/thirdweb-sdk.ts";
import { find, memory, open } from "./app.tsx";

const EXTENSIONS = ["org.example.one", "org.example.two"];
const APP = ["walletConnect", "privy", "dynamic", "thirdweb", "para", "safe", "baseAccount"];

/** Who is logged in at each vendor. */
const vendors: Record<string, () => boolean> = {
  privy: () => privy.isLoggedIn(),
  dynamic: () => dynamic.isLoggedIn(),
  thirdweb: () => thirdweb.wallet() !== undefined,
  para: () => para.isLoggedIn(),
  baseAccount: () => baseAccount.account !== undefined,
};

beforeEach(() => {
  privy.reset();
  privy.onLogin.mockImplementation(() => privy.logIn(EMBEDDED));
  dynamic.reset();
  dynamic.onOpen.mockImplementation(() => dynamic.logIn(DYNAMIC_ALICE));
  thirdweb.reset();
  para.reset();
  baseAccount.reset();
  window.sessionStorage.clear();
});
afterEach(() => void vi.unstubAllGlobals());

function Status() {
  const { status } = useWallet();
  const { connector } = useConnection();
  return <output>{status === "connected" ? connector?.id : status}</output>;
}

/** One app that offers every kind of wallet, in a browser with one extension. */
async function setup() {
  const [first = "", second = ""] = EXTENSIONS;
  onTestFinished(mockWallet({ id: first, name: "Extension One", rdns: first }).announce());
  const adapters = [
    privyAdapter(),
    dynamicAdapter(),
    thirdwebAdapter({ client: { clientId: "client" } }),
    paraAdapter(),
  ];
  const config = createConfig({
    chains: [mainnet, base],
    transports: { [mainnet.id]: http(), [base.id]: http() },
    connectors: [
      walletConnectWallet({ projectId: "0".repeat(32) }),
      ...adapters.map(({ connector }) => connector),
      safeWallet(),
      baseAccountWallet(),
    ],
    ssr: true,
    storage: memory(),
  });
  open(
    config,
    <>
      <CropsKitSession />
      {adapters.map(({ Provider }, index) => (
        <Provider key={index} />
      ))}
      <ConnectModal>
        <button type="button">Connect</button>
      </ConnectModal>
      <Status />
    </>,
  );
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("disconnected"));
  return {
    config,
    ids: () => config.connectors.map(({ id }) => id),
    /** An extension that is slow to announce itself. */
    installSecond: () =>
      onTestFinished(mockWallet({ id: second, name: "Extension Two", rdns: second }).announce()),
  };
}

test("offers every wallet in one picker, except Safe outside of Safe", async () => {
  const { config, ids } = await setup();
  expect(ids()).toEqual([...APP, EXTENSIONS[0]]);
  const offered = orderWallets(config).map(({ id }) => id);
  expect(offered.toSorted()).toEqual(
    ids()
      .filter((id) => id !== "safe")
      .toSorted(),
  );

  fireEvent.click(screen.getByRole("button", { name: "Connect" }));
  const picker = await screen.findByRole("dialog");
  for (const name of ["Extension One", "Privy", "Dynamic", "thirdweb", "Para", "Base Account"])
    expect(within(picker).getByRole("button", { name: new RegExp(`^${name}`) })).toBeDefined();
  expect(within(picker).getByRole("button", { name: /^Scan QR code/ })).toBeDefined();
});

test.each([...Object.keys(vendors), ...EXTENSIONS.slice(0, 1)])(
  "%s connects from the picker and logs out for good with one disconnect",
  async (id) => {
    const { config, ids, installSecond } = await setup();
    // `@privy-io/wagmi` and the like put a list of their own in its place.
    const uids = () => config.connectors.map(({ uid }) => uid);
    const before = uids();
    const { name } = find(config, id);

    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(`^${name}`) }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe(id));
    // Only the vendor that was asked has a user now.
    for (const [vendor, isLoggedIn] of Object.entries(vendors))
      expect(isLoggedIn(), vendor).toBe(vendor === id);

    expect(await act(() => disconnectWallet(config))).toEqual({ failures: [] });
    expect(screen.getByRole("status").textContent).toBe("disconnected");
    for (const [vendor, isLoggedIn] of Object.entries(vendors))
      expect(isLoggedIn(), vendor).toBe(false);

    // The list is still the app's own, and still open to extensions.
    expect(uids()).toEqual(before);
    installSecond();
    expect(ids()).toEqual([...APP, ...EXTENSIONS]);
  },
);

test("moves from one embedded wallet to another", async () => {
  const { config } = await setup();
  await act(() => connect(config, { connector: find(config, "privy") }));
  await act(() => connect(config, { connector: find(config, "dynamic") }));
  expect(screen.getByRole("status").textContent).toBe("dynamic");
  expect(await act(() => disconnectWallet(config))).toEqual({ failures: [] });
  expect(config.state.connections.size).toBe(0);
  expect([privy.isLoggedIn(), dynamic.isLoggedIn()]).toEqual([false, false]);
});

test("connects to the Safe by itself when the same app is open in Safe", async () => {
  embed();
  const { config, ids } = await setup();
  await waitFor(() => expect(getConnection(config).connector?.id).toBe("safe"));
  expect(orderWallets(config).map(({ id }) => id)).not.toContain("safe");
  expect(ids()).toEqual([...APP, EXTENSIONS[0]]);
});

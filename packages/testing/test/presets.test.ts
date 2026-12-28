import { connect, type CreateConnectorFn, createConfig, getConnection } from "@wagmi/core";
import {
  delayedDiscoveryWallet,
  eip5792Wallet,
  hungAuthorizedWallet,
  lockedWallet,
  rejectingWallet,
  wrongChainWallet,
} from "@cropskit/testing";
import { http } from "viem";
import { mainnet } from "viem/chains";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function appWith(...connectors: CreateConnectorFn[]) {
  const config = createConfig({
    chains: [mainnet],
    transports: { [mainnet.id]: http() },
    connectors,
    storage: null,
  });
  const wallet = () => {
    const [connector] = config.connectors;
    if (!connector) throw new Error("The app has no connector");
    return connector;
  };
  return { config, wallet, connect: () => connect(config, { connector: wallet() }) };
}

/** Whether `promise` is still unsettled after an hour. */
async function staysPending(promise: Promise<unknown>): Promise<boolean> {
  let pending = true;
  const settled = () => void (pending = false);
  promise.then(settled, settled);
  await vi.advanceTimersByTimeAsync(3_600_000);
  return pending;
}

test("hungAuthorizedWallet never says whether the site is authorized, but can still connect", async () => {
  const app = appWith(hungAuthorizedWallet());
  expect(await staysPending(app.wallet().isAuthorized())).toBe(true);
  await app.connect();
  expect(getConnection(app.config).status).toBe("connected");
});

test("lockedWallet shares nothing, leaves its unlock prompt open and refuses another", async () => {
  const app = appWith(lockedWallet());
  await expect(app.wallet().isAuthorized()).resolves.toBe(false);
  expect(await staysPending(app.connect())).toBe(true);
  await expect(app.connect()).rejects.toMatchObject({ code: -32002 });
});

test("rejectingWallet declines with EIP-1193 code 4001", async () => {
  await expect(appWith(rejectingWallet()).connect()).rejects.toMatchObject({ code: 4001 });
});

test("wrongChainWallet connects on a chain the app does not list", async () => {
  const app = appWith(wrongChainWallet());
  await app.connect();
  expect(getConnection(app.config)).toMatchObject({ status: "connected", chain: undefined });
});

test("delayedDiscoveryWallet is announced only after its delay", async () => {
  vi.stubGlobal("window", new EventTarget());
  delayedDiscoveryWallet({ announceAfterMs: 800 });
  const { config } = appWith();

  await vi.advanceTimersByTimeAsync(799);
  expect(config.connectors).toHaveLength(0);
  await vi.advanceTimersByTimeAsync(1);
  expect(config.connectors).toHaveLength(1);
});

test("delayedDiscoveryWallet can be uninstalled, before or after it is announced", async () => {
  vi.stubGlobal("window", new EventTarget());
  const early = delayedDiscoveryWallet({ announceAfterMs: 800 });
  early.uninstall();
  await vi.advanceTimersByTimeAsync(800);
  expect(appWith().config.connectors).toHaveLength(0);

  const late = delayedDiscoveryWallet({ announceAfterMs: 800 });
  await vi.advanceTimersByTimeAsync(800);
  expect(appWith().config.connectors).toHaveLength(1);
  late.uninstall();
  expect(appWith().config.connectors).toHaveLength(0);
});

test("eip5792Wallet reports all-chain and per-chain capabilities", async () => {
  const wallet = eip5792Wallet({ isAuthorized: true });
  const [account] = await wallet.provider.request({ method: "eth_accounts" });
  if (!account) throw new Error("The wallet shares no account");
  await expect(
    wallet.provider.request({ method: "wallet_getCapabilities", params: [account] }),
  ).resolves.toEqual({
    "0x0": { atomic: { status: "supported" } },
    "0x1": { paymasterService: { supported: true } },
  });
});

test("every preset can be customised", () => {
  const app = appWith(lockedWallet({ id: "mine", name: "My locked wallet" }));
  expect(app.wallet()).toMatchObject({ id: "mine", name: "My locked wallet" });
});

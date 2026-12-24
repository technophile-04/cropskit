import { connect, type Connector, createConfig, createStorage, disconnect } from "@wagmi/core";
import { projectWalletState } from "@cropskit/core";
import { lockedWallet, type MockWallet, mockWallet, wrongChainWallet } from "@cropskit/testing";
import { http } from "viem";
import { mainnet, sepolia } from "viem/chains";
import { expect, test } from "vite-plus/test";

const ALICE = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";

function memoryStorage() {
  const items = new Map<string, string>();
  return createStorage({
    storage: {
      getItem: (key) => items.get(key),
      setItem: (key, value) => void items.set(key, value),
      removeItem: (key) => void items.delete(key),
    },
  });
}

const appWith = (connectors: MockWallet[], storage = memoryStorage()) =>
  createConfig({
    chains: [mainnet, sepolia],
    transports: { [mainnet.id]: http(), [sepolia.id]: http() },
    connectors,
    storage,
  });

function at(connectors: readonly Connector[], index: number): Connector {
  const connector = connectors[index];
  if (!connector) throw new Error(`The app has no connector ${index}`);
  return connector;
}

test("a fresh app is disconnected", () => {
  expect(projectWalletState(appWith([mockWallet()]))).toEqual({ status: "disconnected" });
});

test("a connected wallet exposes its address, connector and chain", async () => {
  const config = appWith([mockWallet({ accounts: [ALICE], chainId: sepolia.id })]);
  await connect(config, { connector: at(config.connectors, 0) });

  expect(projectWalletState(config)).toEqual({
    status: "connected",
    address: ALICE,
    connector: at(config.connectors, 0),
    chain: sepolia,
  });
});

test("a wallet on a chain the app does not list is unsupported-chain, not disconnected", async () => {
  const config = appWith([wrongChainWallet({ accounts: [ALICE], chainId: 5 })]);
  await connect(config, { connector: at(config.connectors, 0) });

  expect(projectWalletState(config)).toEqual({
    status: "unsupported-chain",
    address: ALICE,
    connector: at(config.connectors, 0),
    chainId: 5,
  });
});

test("waiting on a first wallet's prompt still counts as disconnected", () => {
  const config = appWith([lockedWallet()]);
  void connect(config, { connector: at(config.connectors, 0) });
  expect(config.state.status).toBe("connecting");
  expect(projectWalletState(config)).toEqual({ status: "disconnected" });
});

test("waiting on a second wallet's prompt keeps the first one connected", async () => {
  const config = appWith([mockWallet({ accounts: [ALICE] }), lockedWallet()]);
  await connect(config, { connector: at(config.connectors, 0) });
  void connect(config, { connector: at(config.connectors, 1) });
  expect(projectWalletState(config)).toMatchObject({ status: "connected", address: ALICE });
});

test("a session remembered from the last visit is loading until it is restored", async () => {
  const storage = memoryStorage();
  const beforeReload = appWith([mockWallet()], storage);
  await connect(beforeReload, { connector: at(beforeReload.connectors, 0) });

  const reloaded = appWith([mockWallet()], storage);
  await expect.poll(() => reloaded.state.connections.size).toBe(1);
  expect(projectWalletState(reloaded)).toEqual({ status: "loading" });

  // wagmi reports `connected` here, for a wallet that was never contacted.
  await connect(reloaded, {
    connector: mockWallet({ id: "other", failOnConnect: new Error("No.") }),
  }).catch(() => {});
  expect(reloaded.state.status).toBe("connected");
  expect(projectWalletState(reloaded)).toEqual({ status: "loading" });
});

test("disconnecting returns to disconnected", async () => {
  const config = appWith([mockWallet()]);
  await connect(config, { connector: at(config.connectors, 0) });
  await disconnect(config);
  expect(projectWalletState(config)).toEqual({ status: "disconnected" });
});

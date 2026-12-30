// @vitest-environment jsdom
import { normalizeError } from "@cropskit/core";
import { clearDevWallet, devWallet, getDevPrivateKey } from "@cropskit/dev";
import { runAdapterConformanceSuite } from "@cropskit/testing/conformance";
import {
  connect,
  type Connector,
  createConfig,
  type CreateConnectorFn,
  createStorage,
} from "@wagmi/core";
import { createTransport, http } from "viem";
import { foundry, mainnet } from "viem/chains";
import { expect, onTestFinished, test } from "vite-plus/test";
import { rpcError, startStandIn } from "./local-chain.ts";

// The Dev Wallet approves everything by itself, so there is never a prompt to count.
const promptCount = (): number => 0;
const later = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

runAdapterConformanceSuite("devWallet", (scenario) => {
  window.sessionStorage.clear();
  const items = new Map<string, string>();
  let loads = 0;
  return {
    connector(config) {
      loads += 1;
      const isReload = loads === 2;
      const storage = createStorage({
        storage: {
          // After the reload, an app's own storage takes longer than the app is willing to wait.
          async getItem(key) {
            if (scenario === "never-restores" && isReload) await later(300);
            return items.get(key);
          },
          // There is no prompt to close. What a user can do is to press the app's own Cancel, which
          // disconnects while the wallet is still connecting.
          setItem(key, value) {
            items.set(key, value);
            if (scenario === "cancels") void connector.disconnect();
          },
          removeItem: (key) => void items.delete(key),
        },
      });
      // The suite's app is on mainnet only.
      const connector = devWallet({ allowLiveNetworks: true })({ ...config, storage });
      return connector;
    },
    promptCount,
    endSession: () => clearDevWallet(),
  };
});

runAdapterConformanceSuite("devWallet with an impersonated account", (scenario) => {
  const items = new Map<string, string>();
  let loads = 0;
  let connector: ReturnType<CreateConnectorFn> | undefined;
  return {
    connector(config) {
      loads += 1;
      const isReload = loads === 2;
      /** An Anvil, in as far as connecting needs one. */
      const node = createTransport({
        key: "node",
        name: "Node",
        type: "node",
        retryCount: 0,
        async request({ method }): Promise<any> {
          if (method === "web3_clientVersion") return "anvil/v1.5.1";
          if (method === "eth_chainId") return "0x1";
          if (method !== "anvil_impersonateAccount") throw rpcError(-32_601, "Method not found");
          if (scenario === "cancels") throw rpcError(4001, "Refused.");
          return null;
        },
      });
      const storage = createStorage({
        storage: {
          // Slower than the app is willing to wait, as above. Restoring asks the node nothing.
          async getItem(key) {
            if (scenario === "never-restores" && isReload) await later(300);
            return items.get(key);
          },
          setItem: (key, value) => void items.set(key, value),
          removeItem: (key) => void items.delete(key),
        },
      });
      connector = devWallet({
        allowLiveNetworks: true,
        impersonateAddress: "0x1111111111111111111111111111111111111111",
      })({ ...config, storage, transports: { [mainnet.id]: () => node } });
      return connector;
    },
    promptCount,
    // Nodes do not take an account back by themselves. This is what a wallet would report.
    endSession: () => connector?.onDisconnect(),
  };
});

test("an impersonated account needs a local node, and connecting says so", async () => {
  const other = await startStandIn("other");
  onTestFinished(other.stop);
  const reasons: unknown[] = [];
  for (const url of [other.url, "http://127.0.0.1:1"]) {
    const config = createConfig({
      chains: [foundry],
      connectors: [devWallet({ impersonateAddress: "0x1111111111111111111111111111111111111111" })],
      transports: { [foundry.id]: http(url, { retryCount: 0 }) },
    });
    const [connector]: readonly Connector[] = config.connectors;
    if (!connector) throw new Error("The app has no connector.");
    reasons.push(await connect(config, { connector }).then(() => "connected", normalizeError));
  }
  expect(reasons).toMatchObject([
    { code: "E_PROVIDER_UNAVAILABLE", cause: { code: "E_NOT_LOCAL_NODE" } },
    { code: "E_PROVIDER_UNAVAILABLE", cause: { name: "HttpRequestError" } },
  ]);
  expect(getDevPrivateKey()).toBeUndefined();
});

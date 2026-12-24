import type { CreateConnectorFn } from "@wagmi/core";
import { type MockWallet, mockWallet, rejectingWallet } from "@cropskit/testing";
import { runAdapterConformanceSuite } from "@cropskit/testing/conformance";

const neverRestores =
  (wallet: MockWallet): CreateConnectorFn =>
  (config) =>
    Object.assign(wallet(config), { isAuthorized: () => new Promise<never>(() => {}) });

runAdapterConformanceSuite("mockWallet", (scenario) => {
  const wallet = scenario === "cancels" ? rejectingWallet() : mockWallet();
  return {
    connector: scenario === "never-restores" ? neverRestores(wallet) : wallet,
    promptCount: () => wallet.promptCount(),
    endSession: () => wallet.emitAccountsChanged([]),
  };
});

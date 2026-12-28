# @cropskit/testing

Mock Wallets for testing `wagmi` v3 apps without a browser extension, and a suite that checks wallet adapters.

## Mock Wallet

`mockWallet()` is an ordinary `wagmi` connector. It answers prompts by itself, and you drive it from the wallet's side.

```ts
import { connect, createConfig, http } from "@wagmi/core";
import { mockWallet } from "@cropskit/testing";
import { mainnet } from "viem/chains";

export async function connectAndSwitchChain(): Promise<void> {
  const wallet = mockWallet({ name: "Test Wallet", chainId: mainnet.id });
  const config = createConfig({
    chains: [mainnet],
    connectors: [wallet],
    transports: { [mainnet.id]: http() },
  });
  const [connector] = config.connectors;

  await connect(config, { connector });
  wallet.emitChainChanged(5);
  wallet.emitAccountsChanged([]); // the user revokes the site
  console.log(wallet.promptCount()); // 1
}
```

- The wallet keeps its state between configs. To simulate a reload, pass the same one to a second `createConfig` that shares `storage`.
- `isAuthorized: true` starts it as already approved for this site.
- To test EIP-6963 discovery, give it an `rdns` and call `wallet.announce()` instead of adding it to `connectors`. That needs a `window`; in Node, `new EventTarget()` is enough.
- `onSwitchChain` answers a request to switch chain: resolve to approve it, or reject to decline.
- `answers` scripts any other method by name, such as `{ personal_sign: ([message]) => signature }`. Without one, signing messages and sending transactions fail with code `4200`.

## Failure presets

Each is a Mock Wallet that fails in one way, and takes the same options as `mockWallet`.

- `hungAuthorizedWallet`: never answers whether the site is authorized.
- `lockedWallet`: shares nothing, and its unlock prompt stays open.
- `rejectingWallet`: the user declines, with code `4001`.
- `wrongChainWallet`: connects on a chain your app does not list.
- `delayedDiscoveryWallet`: announces itself late. Leave it out of `connectors`, and call its `uninstall()` when the test ends.

`eip5792Wallet` is a capability preset with the same options. It reports capabilities under `"0x0"` and `"0x1"`.

## Conformance Suite

Run it against every wallet adapter you write. It needs Vitest, and has its own entry point so that the wallets above do not.

```ts
import { type MockWallet, mockWallet, rejectingWallet } from "@cropskit/testing";
import { runAdapterConformanceSuite } from "@cropskit/testing/conformance";
import type { CreateConnectorFn } from "@wagmi/core";

const neverRestores =
  (wallet: MockWallet): CreateConnectorFn =>
  (config) =>
    Object.assign(wallet(config), { isAuthorized: () => new Promise<never>(() => {}) });

runAdapterConformanceSuite("my adapter", (scenario) => {
  const wallet = scenario === "cancels" ? rejectingWallet() : mockWallet();
  return {
    // Yours, built on a fake vendor SDK that follows `scenario`.
    connector: scenario === "never-restores" ? neverRestores(wallet) : wallet,
    promptCount: () => wallet.promptCount(),
    endSession: () => wallet.emitAccountsChanged([]),
  };
});
```

The scenarios are `"approves"`, `"cancels"` and `"never-restores"`. In the last one, login works but the check for an existing session never answers.

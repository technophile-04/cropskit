# @cropskit/testing

Mock Wallets, failure presets, and the adapter Conformance Suite for testing wagmi apps.

Mock Wallets are ordinary `wagmi` connectors that a test drives from the wallet's side, so no browser extension is needed.

## Install

```sh
npm install -D @cropskit/testing @wagmi/core viem vitest
```

## Usage

```ts
import { mockWallet } from "@cropskit/testing";
import { connect, createConfig, http } from "@wagmi/core";
import { mainnet } from "viem/chains";
import { expect, test } from "vitest";

test("connects with a single prompt", async () => {
  const wallet = mockWallet({ name: "Test Wallet", chainId: mainnet.id });
  const config = createConfig({
    chains: [mainnet],
    connectors: [wallet],
    transports: { [mainnet.id]: http() },
  });
  const [connector] = config.connectors;

  await connect(config, { connector });
  expect(wallet.promptCount()).toBe(1);
});
```

Presets such as `lockedWallet` and `rejectingWallet` reproduce one failure each. To check a wallet adapter of your own, run `runAdapterConformanceSuite` from `@cropskit/testing/conformance`, which needs Vitest.

## Documentation

- [`@cropskit/testing` reference](https://cropskit.vercel.app/docs/reference/testing)
- [AGENTS.md](AGENTS.md), a guide for coding agents that matches the installed version

## License

[MIT](LICENSE).

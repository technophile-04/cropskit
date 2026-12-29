# @cropskit/dev

Dev Wallet for local Hardhat and Anvil chains.

It approves every request by itself, so browsers and coding agents can click through an app without an extension or a prompt.

## Install

In an app that already uses `wagmi` v3 and `viem` v2:

```sh
npm install @cropskit/dev @cropskit/core
```

## Usage

```ts
import { devWallet } from "@cropskit/dev";
import { createConfig, http, injected } from "wagmi";
import { foundry } from "wagmi/chains";

export const config = createConfig({
  chains: [foundry],
  connectors: [injected(), devWallet()],
  ssr: true,
  transports: { [foundry.id]: http("http://127.0.0.1:8545") },
});
```

A new account has no ETH. Fund it with `npx @cropskit/cli dev fund --address <address>`.

The Dev Wallet only works on chains 31337 and 1337 by default, and stays out of the picker when the config has neither. Never give it a key that holds real funds, because the key ends up in the bundle.

## Documentation

- [`@cropskit/dev` reference](https://cropskit.vercel.app/docs/reference/dev)
- [AGENTS.md](https://github.com/technophile-04/cropskit/blob/main/packages/dev/AGENTS.md), the guide for coding agents, which the package also ships for its own version

## License

[MIT](https://github.com/technophile-04/cropskit/blob/main/packages/dev/LICENSE).

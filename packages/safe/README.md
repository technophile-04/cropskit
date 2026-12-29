# @cropskit/safe

Safe Apps adapter for cropskit.

Inside Safe, the app connects to the Safe that opened it. The connector loads Safe's SDK only when the app is embedded in an iframe, asks the embedding page once, and gives up if no Safe answers. It stays out of the picker everywhere.

## Install

In an app that already uses `wagmi` v3 and `viem` v2:

```sh
npm install @cropskit/safe @cropskit/core @safe-global/safe-apps-sdk @safe-global/safe-apps-provider
```

## Usage

```ts
import { safeWallet } from "@cropskit/safe";
import { createConfig, http } from "wagmi";
import { mainnet } from "wagmi/chains";

export const config = createConfig({
  chains: [mainnet],
  connectors: [safeWallet()],
  ssr: true,
  transports: { [mainnet.id]: http() },
});
```

Safe opens your app in an iframe, so serve `manifest.json` with CORS headers and allow framing by `https://app.safe.global`.

## Documentation

- [`@cropskit/safe` reference](https://cropskit.vercel.app/docs/reference/safe)
- [AGENTS.md](https://github.com/technophile-04/cropskit/blob/main/packages/safe/AGENTS.md), the guide for coding agents, which the package also ships for its own version

## License

[MIT](https://github.com/technophile-04/cropskit/blob/main/packages/safe/LICENSE). Third-party artwork is credited in [THIRD-PARTY-NOTICES.md](https://github.com/technophile-04/cropskit/blob/main/packages/safe/THIRD-PARTY-NOTICES.md).

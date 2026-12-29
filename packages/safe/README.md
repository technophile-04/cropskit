# @cropskit/safe

Safe Apps adapter for cropskit.

Inside Safe, the app connects to the Safe that opened it. On any other page the connector stays out of the picker and never loads Safe's SDK.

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
- [AGENTS.md](AGENTS.md), a guide for coding agents that matches the installed version

## License

[MIT](LICENSE). Third-party artwork is credited in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

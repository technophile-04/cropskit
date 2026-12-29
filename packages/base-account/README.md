# @cropskit/base-account

Base Account adapter for cropskit.

It connects Base Account, the passkey wallet from Base, as a `wagmi` connector. The SDK loads only when the user connects or has a session to restore, and its telemetry is always off.

## Install

In an app that already uses `wagmi` v3 and `viem` v2:

```sh
npm install @cropskit/base-account @cropskit/core @base-org/account
```

## Usage

```ts
import { baseAccountWallet } from "@cropskit/base-account";
import { createConfig, http } from "wagmi";
import { base } from "wagmi/chains";

export const config = createConfig({
  chains: [base],
  connectors: [baseAccountWallet({ appName: "My app" })],
  ssr: true,
  transports: { [base.id]: http() },
});
```

Do not send `Cross-Origin-Opener-Policy: same-origin`, because Base Account's window cannot answer the page then.

## Documentation

- [`@cropskit/base-account` reference](https://cropskit.vercel.app/docs/reference/base-account)
- [AGENTS.md](https://github.com/technophile-04/cropskit/blob/main/packages/base-account/AGENTS.md), the guide for coding agents, which the package also ships for its own version

## License

[MIT](https://github.com/technophile-04/cropskit/blob/main/packages/base-account/LICENSE). Third-party artwork is credited in [THIRD-PARTY-NOTICES.md](https://github.com/technophile-04/cropskit/blob/main/packages/base-account/THIRD-PARTY-NOTICES.md).

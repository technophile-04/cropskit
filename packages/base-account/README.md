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
- [AGENTS.md](AGENTS.md), a guide for coding agents that matches the installed version

## License

[MIT](LICENSE). Third-party artwork is credited in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

# @cropskit/walletconnect

WalletConnect Pairing Transport for cropskit.

It connects mobile Wallets as a `wagmi` connector, and downloads the WalletConnect SDK only when the user connects or has a session to restore. SDK telemetry is off.

## Install

In an app that already uses `wagmi` v3 and `viem` v2:

```sh
npm install @cropskit/walletconnect @cropskit/core @walletconnect/universal-provider
```

## Usage

Create a project in the [Reown dashboard](https://dashboard.reown.com) and add your app's origins to its allowed domains.

```ts
import { walletConnectWallet } from "@cropskit/walletconnect";
import { createConfig, http } from "wagmi";
import { mainnet } from "wagmi/chains";

export const config = createConfig({
  chains: [mainnet],
  connectors: [walletConnectWallet({ projectId: "YOUR_PROJECT_ID" })],
  ssr: true,
  transports: { [mainnet.id]: http() },
});
```

`@cropskit/walletconnect/catalog` is an optional Deep-Link Catalog, for opening a Wallet on the same phone.

## Documentation

- [`@cropskit/walletconnect` reference](https://cropskit.vercel.app/docs/reference/walletconnect)
- [AGENTS.md](AGENTS.md), a guide for coding agents that matches the installed version

## License

[MIT](LICENSE). Third-party artwork is credited in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

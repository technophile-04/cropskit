# @cropskit/walletconnect

WalletConnect Pairing Transport for cropskit.

It connects mobile Wallets as a `wagmi` connector. The WalletConnect SDK loads when the user connects, or already when they point at or focus the pairing option in the `@cropskit/ui` dialog. A page load starts it only to restore an earlier session. SDK telemetry is off.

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
- [AGENTS.md](https://github.com/technophile-04/cropskit/blob/main/packages/walletconnect/AGENTS.md), the guide for coding agents, which the package also ships for its own version

## License

[MIT](https://github.com/technophile-04/cropskit/blob/main/packages/walletconnect/LICENSE). Third-party artwork is credited in [THIRD-PARTY-NOTICES.md](https://github.com/technophile-04/cropskit/blob/main/packages/walletconnect/THIRD-PARTY-NOTICES.md).

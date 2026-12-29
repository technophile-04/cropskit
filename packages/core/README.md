# @cropskit/core

Headless, zero-dependency wallet-connection core for wagmi and viem.

It adds no store: connection state stays in your `wagmi` config, and these functions read it or act on it. In React, use the hooks in [`@cropskit/react`](https://www.npmjs.com/package/@cropskit/react), which call them for you.

## Install

```sh
npm install @cropskit/core @wagmi/core viem
```

## Usage

```ts
import { disconnectWallet, projectWalletState, restoreSession } from "@cropskit/core";
import { createConfig, http, injected } from "@wagmi/core";
import { mainnet } from "viem/chains";

const config = createConfig({
  chains: [mainnet],
  connectors: [injected()],
  transports: { [mainnet.id]: http() },
});

// Reopens the last-used Wallet without a prompt, and gives it three seconds to answer.
await restoreSession(config);

const wallet = projectWalletState(config);
if (wallet.status === "connected") console.log(wallet.address, wallet.chain.name);

// Ends every connection, even if one Wallet fails to log out.
await disconnectWallet(config);
```

Separate entry points hold the rest, so an app only loads what it imports: `/config` for server code, `/pairing` for Pairing Transports and QR codes, `/session` for Session Connectors, `/capabilities` for EIP-5792 batches and `/siwe` for Sign-In with Ethereum. Exports under `/experimental` follow draft ERCs and can break in any release.

## Documentation

- [`@cropskit/core` reference](https://cropskit.vercel.app/docs/reference/core)
- [AGENTS.md](https://github.com/technophile-04/cropskit/blob/main/packages/core/AGENTS.md), the guide for coding agents, which the package also ships for its own version

## License

[MIT](https://github.com/technophile-04/cropskit/blob/main/packages/core/LICENSE).

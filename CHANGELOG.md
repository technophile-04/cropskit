# Changelog

All `@cropskit/*` packages share one version and are released together. Before `1.0.0`, a minor release can contain breaking changes. Exports under `/experimental` can break in any release.

## 0.1.1

Released on 2026-12-30. Fixes for connecting on a computer and for apps that use `createConfig({ client })`, and a few small additions.

**Fixed**

- `@cropskit/react` contacts no relay on a computer until the user asks for a wallet app. Before, a Wallet with a `desktopLink` started a WalletConnect pairing whenever the dialog opened. If you draw your own dialog and show wallet app links on a computer, call `setOpen(true)` again from the picker to prepare them.
- `devWallet()` and `walletConnectWallet()` use the `client` of `createConfig({ client })`. Before, they used only `transports`, so such an app lost its own RPC. This needs `useWallet` or `restoreSession` on the page.
- The connect views of `@cropskit/ui` and the shadcn registry blocks show users what went wrong, without the advice meant for developers.
- In `@cropskit/core`, a disconnect right after `restoreSession` starts calls the restore off. Before, the Wallet could connect anyway.
- `@cropskit/dev` unlocks an impersonated account before each transaction, so it keeps working after the local node restarts.

**Added**

- `devWallet({ name, autoConnect })`: `name` is what the picker shows, and `autoConnect` connects without a click, on a local chain only. It leaves alone a user who disconnected or used another Wallet last. Leave local chains out of production, or it connects your visitors too.
- `data-address` on the connect button, in `@cropskit/ui` and the registry blocks, has the whole address while a Wallet is connected.
- `@cropskit/react` exports the `WalletState` type.

The registry blocks are copies, so add them again to get their changes.

## 0.1.0

The first release. It needs `wagmi` v3 and `viem` v2, and the React packages need React 19 or later.

- `@cropskit/core` projects the Wallet State from `wagmi`, orders the Wallets found through Discovery, restores the last-used Wallet with a deadline, and disconnects every connection at once. Separate entry points cover Pairing Transports, Session Connectors, Capabilities and Sign-In with Ethereum. Draft ERCs are under `/experimental`.
- `@cropskit/react` has headless hooks for the Wallet State, Discovery, Connection Attempts, Network Switches, Capabilities and Sign-In with Ethereum, with support for server rendering.
- `@cropskit/ui` has an accessible connect button, connect dialog, account popover, network switcher and inline panels, themed with shadcn/ui tokens. The same surfaces are available as shadcn registry blocks to copy and edit.
- `@cropskit/walletconnect` is a Pairing Transport that loads the WalletConnect SDK only when it is needed, with an optional Deep-Link Catalog.
- `@cropskit/privy`, `@cropskit/dynamic`, `@cropskit/thirdweb` and `@cropskit/para` turn a vendor's login into a Session Connector.
- `@cropskit/safe` and `@cropskit/base-account` connect an app that runs inside Safe, and Base Account.
- `@cropskit/dev` is a Dev Wallet for local Anvil and Hardhat chains.
- `@cropskit/testing` has Mock Wallets, failure presets, a simulated chain and the Conformance Suite.
- `@cropskit/cli` checks an app's setup with `cropskit doctor`, installs packages with `cropskit add`, and drives a local chain with `cropskit dev`.

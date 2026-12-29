# Changelog

All `@cropskit/*` packages share one version and are released together. Before `1.0.0`, a minor release can contain breaking changes. Exports under `/experimental` can break in any release.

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

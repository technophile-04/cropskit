# 0002: Keep `wagmi` as the only store and bridge auth vendors at EIP-1193

**Decision:** `wagmi` v3 + `viem` v2 is the only connection store. `cropskit` never mirrors connection state, never wraps `createConfig`, and never adds its own provider-nesting layer.

- Standard wallets are plain `wagmi` connectors (`CreateConnectorFn`), with optional 3-field display hints (`WalletMeta`).
- Auth-based vendors (Privy, Dynamic, thirdweb, Para) plug in through **`sessionConnector()`** — a small helper that wraps a vendor's EIP-1193 signer and 4-method session (`restore`, `login`, `logout`, `subscribe`) into an ordinary `wagmi` connector.

## Why not the alternatives

- **Use vendor wagmi-glue packages (`@privy-io/wagmi`, `@dynamic-labs/wagmi-connector`):** Their source code overwrites `wagmi`'s internal connector list and turns off EIP-6963 discovery, breaking mixed wallet pickers. Dynamic and thirdweb's glue still pin `wagmi` v2.
- **Mirror `wagmi` in a second store (like AppKit + Valtio):** Creates state drift, locked-wallet "falsely connected" reloads, and SSR cross-request leaks.

## What this changes

- Browser wallets, WalletConnect, Safe, Base Account, local dev wallets, and Privy/Dynamic/thirdweb/Para all coexist cleanly inside one `WagmiConfig`.
- Clicking Disconnect logs out both `wagmi` and the vendor; logging out inside the vendor disconnects `wagmi`. No ghost sessions.
- Each vendor adapter lives in its own tiny package (`@cropskit/privy`, etc.) and peer-depends only on its own SDK. Core stays clean.

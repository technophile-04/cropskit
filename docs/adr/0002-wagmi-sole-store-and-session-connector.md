# 0002: `wagmi` v3 + `viem` v2 as the sole store and `sessionConnector()` at EIP-1193

We decided that **`wagmi` v3 + `viem` v2 is the sole store and authority** for connection, account, chain, and RPC state — `@cropskit/core` introduces no second connection store, no `createConfig` wrapper, and no custom React provider-nesting framework. Every **Wallet** is a standard `wagmi` `CreateConnectorFn` (with optional 3-field **Wallet Metadata**), and auth-bearing external vendors (Privy, Dynamic, thirdweb, Para) integrate via a single deep helper — **`sessionConnector()`** — that bridges the vendor's EIP-1193 signer and four-method **Wallet Session** (`restore`, `login`, `logout`, `subscribe`) into an ordinary `wagmi` connector.

## Considered Options

- **Two-topology adapter framework with custom `<WalletProvider>` slot composition (`OuterAuth` / `WagmiOverride` / `InnerBridge`):** Rejected. Auditing `@privy-io/wagmi@4.0.20` and `@dynamic-labs/wagmi-connector@5.28.0` source code proved those vendor wagmi-glue packages overwrite `config._internal.connectors` and disable EIP-6963 discovery (breaking mixed pickers), while Dynamic and thirdweb's wagmi glue still pin `wagmi` v2. Wrapping `WagmiProvider` also risks stalling on future `wagmi` majors.
- **Custom connection store mirroring wagmi (AppKit/Valtio pattern):** Rejected. Directly causes state drift (`appkit#5748`), locked-wallet false-connected bugs (`appkit#5865`), and SSR cross-request leakage (`appkit#5571`).

## Consequences

- Mixing EIP-6963 browser wallets, WalletConnect, Safe, Base Account, **Dev Wallet**, and Privy/Dynamic/thirdweb/Para inside one app-owned `WagmiConfig` works cleanly without vendor bridges hijacking the connector list.
- `useDisconnect()` naturally awaits `connector.disconnect()` → `session.logout()`, and vendor-side logout fires `subscribe(null)` → wagmi `disconnect`, preventing ghost reconnects.
- Vendor login opens the vendor's own UI (`presents: 'external'`) while `cropskit`'s modal steps aside; apps that want inline custom email forms compose the vendor's own input inside their UI.
- Each vendor adapter package (`@cropskit/privy`, `@cropskit/dynamic`, `@cropskit/thirdweb`, `@cropskit/para`) owns ~60 lines of EIP-1193 bridge code and peer-depends solely on its own vendor SDK, keeping `@cropskit/core` free of vendor code and licenses.

# 0004: First-class mobile QR & deep links over a pluggable `PairingTransport`

**Decision:** Keep mobile pairing first-class without locking into Reown. Core defines a minimal **`PairingTransport`** interface (`connect({ onUri, signal })`). `@cropskit/walletconnect` ships as Transport #1 using `showQrModal: false`, a vendored MIT QR encoder, pre-fetched `<a href>` deep links from an optional static catalog, `telemetryEnabled: false`, and strict lazy loading (starts only on user click or existing session).

## Why not the alternatives

- **Skip WalletConnect for ideological purity:** Today, WalletConnect is the only mobile pairing protocol supported by most phone wallets. Dropping it makes `cropskit` feel worse than RainbowKit on mobile.
- **Use WalletConnect's built-in modal (`showQrModal: true`):** Pulls in proprietary `@reown/appkit` (489 packages + mandatory telemetry).
- **Use `wagmi`'s stock `walletConnect()` directly:** Its `setup()` initializes eagerly during `createConfig()`, causing Next.js SSR `indexedDB` crashes, React StrictMode double-init, and network traffic before the user clicks anything.

## What this changes

- `@cropskit/core` stays 100% MIT with zero WalletConnect dependency; apps opt into `@cropskit/walletconnect` only when needed.
- Desktop QR renders instantly with zero telemetry; mobile taps open real pre-fetched `<a href>` universal links (fixing Safari's "address is invalid" bug) with a 2-second fallback to Install / Copy / QR.
- When an open-source mobile relay (like Open Lavatory) matures, it drops into `PairingTransport` with zero UI changes.

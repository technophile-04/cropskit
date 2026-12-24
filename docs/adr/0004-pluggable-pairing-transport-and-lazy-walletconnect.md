# 0004: Pluggable `PairingTransport` seam with first-class lazy WalletConnect UX

We decided to treat mobile QR and deep-link pairing as a **P0 first-class UX**, delivered through a minimal core **`PairingTransport`** interface (`connect({ onUri, signal })`), with `@cropskit/walletconnect` shipped as Transport #1 using `showQrModal: false`, a vendored MIT QR encoder, pre-fetched `<a href>` universal deep links from an optional static **Deep-Link Catalog**, explicit `telemetryEnabled: false`, and strict lazy initialization (only on user click or existing stored session).

## Considered Options

- **Drop WalletConnect by default for strict zero-Reown purity:** Rejected. In late 2026, WalletConnect remains the only mobile-to-desktop pairing protocol with broad mobile wallet adoption (`Open Lavatory` is still PoC; `ERC-7946 UWULink` is one-way QR). Hiding or degrading mobile QR would make `cropskit` feel like a lesser experience than RainbowKit.
- **Use WalletConnect's default `showQrModal: true` or bundle `@reown/appkit`:** Rejected. Pulls in `@reown/appkit` (proprietary Reown Community License, mandatory telemetry, 489 packages) and breaks MIT cleanliness.
- **Eagerly construct `wagmi`'s stock `walletConnect()` inside `createConfig()`:** Rejected. Source inspection of `@wagmi/connectors@8.2.5` showed its `setup()` eagerly calls `getProvider()`, causing Next.js SSR `indexedDB is not defined` crashes (`rainbowkit#2476`), StrictMode/HMR double initialization (`rainbowkit#2372`), and page-load network traffic before user intent.

## Consequences

- `@cropskit/core` remains 100% MIT with zero dependency on `@walletconnect/ethereum-provider` or Reown; apps opt into `@cropskit/walletconnect` as an isolated peer package.
- Users get RainbowKit-or-better desktop QR and mobile deep-link polish (fixing Safari's top open RainbowKit issue `#1336` by pre-fetching the URI before tap and using real `<a href>` universal links with 2-second fallback to Install / Copy / QR).
- Because the UI consumes only `PairingTransport`, an open-source mobile pairing relay (`Open Lavatory` or a future community open WalletConnect alternative) can drop in later with zero UI or app-code changes.

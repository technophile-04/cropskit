# Non-goals

cropskit connects wallets to apps. These stay out, so that it remains small and neutral.

- **Swaps, on-ramps, portfolios, price feeds, transaction history and push notifications.** Apps can add these through the account menu's extension slot.
- **Wallet rankings or sponsored slots.** Installed wallets come first, then recently used ones. Position is never for sale.
- **Non-EVM chains** such as Solana, Bitcoin or Stellar.
- **Running a relay, gateway or analytics backend.** Pairing goes through a pluggable **Pairing Transport**, so an open relay can plug in without cropskit operating one.
- **Telemetry**, including the opt-in kind.
- **`wagmi` v1 or v2.** cropskit supports `wagmi` v3 with `viem` v2.
- **Code from Reown AppKit.** Its license claims rights over derivative work, so we don't copy, port or adapt its source. See [ADR 0001](docs/adr/0001-independent-mit-dco-brand.md).

To change one of these, open an issue that makes the case before writing code.

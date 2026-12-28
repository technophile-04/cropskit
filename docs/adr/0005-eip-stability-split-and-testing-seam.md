# 0005: Separate Final EIPs from Drafts, fix `wagmi` reconnect, and ship agent testing/dev tools

**Decision:**
1. **Standards split:** Finalized standards (EIP-1193, EIP-6963, SIWE, ERC-1271/6492, EIP-5792 + paymasters, EIP-7702 delegation status) live in stable core — including merging EIP-5792's `"0x0"` all-chain capabilities that `viem@2.58.15` ignores. Draft/Review ERCs (`7715`, `7811`, `7846`, `7828`/`7930`) stay under `/experimental/*` with no semver promise.
2. **Single-session deadline reconnect:** On reload, restore only the last-used wallet (`recentConnectorId`), enforce a per-wallet timeout so hung extensions never freeze the app, and disconnect every active session in one click (unless multi-connection is explicitly enabled).
3. **First-class testing & local dev:** Ship `@cropskit/testing` (deterministic Mock Wallets and failure presets + conformance suite) and `@cropskit/dev` (local ephemeral wallet + Hardhat/Anvil agent CLI), completely independent of `burner-connector`.

## Why not the alternatives

- **Use `wagmi` v3's default `reconnect()`:** Verified in live tests to restore *every* authorized extension (breaking 1-click disconnect) and hang forever if a single extension never answers `isAuthorized()`.
- **Put Draft ERCs in core:** Drafts change wire methods (ERC-7715 already renamed `wallet_grantPermissions` → `wallet_requestExecutionPermissions`), which would force breaking core releases.
- **Wait on `burner-connector`:** `burner-connector@0.0.22` hard-depends on `wagmi` v2 and RainbowKit. Decoupling lets `cropskit` move immediately and gives AI coding agents a real local wallet and CLI out of the box.

## What this changes

- Eliminates ghost reconnects and hung-extension freezes by design.
- Agents can test every wallet failure mode without browser extensions and control local Hardhat/Anvil wallets directly from the terminal.
- `burner-connector` and `@scaffold-ui/*` upgrade to `wagmi ^2 || ^3` on their own downstream track.

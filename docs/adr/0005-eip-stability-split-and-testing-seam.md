# 0005: EIP stability split, single-session deadline reconnect, and first-class agent testing/dev seam

We decided to:
1. Keep **core/stable** strictly to finalized Ethereum standards (EIP-1193, EIP-6963, EIP-4361 SIWE, ERC-1271/6492, EIP-5792 + ERC-7677, EIP-7702 delegation status — including merging EIP-5792's `"0x0"` all-chain capability key that `viem@2.58.15` currently misses) while isolating all Draft/Review ERCs (`7715`, `7811`, `7846`, `7828`/`7930`) under `/experimental/*` with no semver promise.
2. Override `wagmi`'s default multi-wallet `reconnect()` behavior with **single-session reconnect (`recentConnectorId` only) + per-connector `isAuthorized` deadlines** and one-click full disconnect (unless multi-connection is explicitly opted in).
3. Ship **`@cropskit/testing`** (deterministic **Hostile Wallet** + **Conformance Suite**) and **`@cropskit/dev`** (`devWallet()` + Hardhat/Foundry agent CLI) as first-class packages decoupled from legacy `burner-connector@0.0.22`.

## Considered Options

- **Rely on `wagmi` v3's stock `reconnect()`:** Rejected. Live tests against `@wagmi/core@3.6.10` proved `reconnect()` restores *every* authorized connector (causing 1-click disconnect to leave the user still connected when 3 extensions are authorized) and hangs `wagmi`'s internal reconnect lock permanently if a single extension's `isAuthorized()` never settles.
- **Put Draft ERCs (`7715`, `7811`, `7828`) into core:** Rejected. `ERC-7715` already renamed its wire method (`wallet_grantPermissions` → `wallet_requestExecutionPermissions`, leaving `viem/experimental` stale), and `EIP-8141` frame transactions are coming in Hegotá. Isolating drafts prevents breaking semver in core.
- **Wait on `burner-connector` and `@scaffold-ui/*` before building:** Rejected. `burner-connector@0.0.22` hard-depends on `wagmi@2.19.5` and `@rainbow-me/rainbowkit@2.2.11`. Decoupling `@cropskit/dev` + `@cropskit/testing` lets `cropskit` move immediately AND solves the verified 24/24 Ethevals agent failure mode where coding agents waste turns hand-writing broken fake wallets.

## Consequences

- Eliminates ghost reconnects (`rainbowkit#2128`, `#2401`) and hung-extension freezes (`rainbowkit#2247`) by construction.
- Gives AI coding agents both a zero-extension deterministic testing harness (`@cropskit/testing`) and a terminal-driven local dev wallet control plane (`cropskit dev ...` against Hardhat/Anvil).
- `burner-connector` and `@scaffold-ui/*` receive clean `wagmi ^2 || ^3` bumps independently on the downstream SE-2 adoption track.

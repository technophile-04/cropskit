# cropskit

The wallet-connection layer that bridges Ethereum applications (`wagmi` v3 + `viem` v2) and user **Wallets** without vendor lock-in, hidden telemetry, or duplicate state.

## Language

### Core connection model

**Wallet**:
A signing endpoint exposed to `wagmi` as a standard `CreateConnectorFn`, whether discovered via EIP-6963, paired over a **Pairing Transport**, run locally as a **Dev Wallet**, or backed by an external **Wallet Session**.
_Avoid_: Provider, adapter-wrapper, account-provider

**Wallet Metadata**:
Optional presentation hints attached to a **Wallet** describing how it presents UI (`inline` or `external`), which modal group it belongs to, and whether it appears in the picker.
_Avoid_: Wallet config, wallet registry entry

**Wallet Session**:
The four-operation lifecycle (`restore`, `login`, `logout`, `subscribe`) owned by an external authentication product such as Privy, Dynamic, thirdweb, or Para that produces an EIP-1193 signer for a **Session Connector**.
_Avoid_: Auth state, vendor context, embedded connection

**Session Connector**:
A standard `wagmi` **Wallet** produced by wrapping a **Wallet Session** at the EIP-1193 boundary so connect, passive restore, and logout flow through `wagmi` with a single source of truth.
_Avoid_: Vendor bridge, auth adapter, wagmi wrapper

**Connection Attempt**:
A single, cancellable user-initiated flow to connect a **Wallet** or complete a **Pairing Transport** handshake, tracked by an attempt identifier so late or stale outcomes cannot overwrite newer UI state.
_Avoid_: Pending state, modal state, login request

**Network Switch**:
A single, cancellable user-initiated request to move the connected **Wallet** to a configured chain, bounded by a deadline. It completes when the wallet arrives on that chain, and is cleared automatically when the wallet leaves that chain again, changes account or wallet, or disconnects.
_Avoid_: Chain modal state, switch mutation, chain request

**Wallet State**:
The discriminated union projected purely from `wagmi`'s live connection (`loading`, `disconnected`, `connected`, `unsupported-chain`).
_Avoid_: Account status, isConnected flag, session snapshot

### Discovery & pairing

**Discovery**:
Live enumeration of browser-injected **Wallets** via EIP-6963 deduplicated by reverse-DNS identifier (`rdns`), with legacy `window.ethereum` surfaced only when zero EIP-6963 providers announce.
_Avoid_: Wallet list, injected scan, `isMetaMask` check

**Pairing Transport**:
A pluggable mobile-to-desktop channel that emits a pairing URI for QR or deep-link handoff and resolves to an EIP-1193 signer (with WalletConnect as Transport #1 and open relays such as Open Lavatory supported on the same contract).
_Avoid_: WalletConnect wrapper, relay client, QR bridge

**Deep-Link Catalog**:
An optional, static data table mapping popular mobile **Wallets** to universal link templates and icons for use over a **Pairing Transport**, kept outside the core runtime.
_Avoid_: Built-in wallet list, hardcoded wallets

### Standards & capabilities

**Capability**:
A wallet- or chain-level Ethereum feature probed lazily at runtime for a specific account and chain (such as EIP-5792 atomic batching, ERC-7677 paymasters, or EIP-7702 delegation), never statically declared by a **Wallet** adapter.
_Avoid_: Wallet feature flag, provider tier

**Experimental Extension**:
An opt-in module for Draft or Review ERCs (such as ERC-7715 permissions, ERC-7811 assets, ERC-7846 connect capabilities, or ERC-7828/7930 interoperable addresses) isolated under an unstable subpath with no semver guarantee until finalized.
_Avoid_: Beta feature, preview hook

### Developer & agent verification

**Dev Wallet**:
An ephemeral local-development **Wallet** backed by a local private key for Hardhat or Anvil, controllable by both browser users and coding agents through the local dev CLI.
_Avoid_: Burner hack, test account

**Hostile Wallet**:
A deterministic scripted **Wallet** in the testing kit that simulates real-world failure modes (hung authorization, locked state, user rejection, delayed **Discovery**, stale session, or multi-wallet ghost reconnect) without browser extensions.
_Avoid_: Fake provider, stub connector

**Conformance Suite**:
The automated test harness every official and third-party **Wallet** or **Session Connector** must pass to verify single-click logout, popup-free passive restore, cancellation recovery, and zero pre-intent network egress.
_Avoid_: Integration test, smoke check

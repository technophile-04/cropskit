# cropskit

Wallet connection for `wagmi` v3 and `viem` v2. Small, quiet, MIT.

> **Status:** pre-release (`0.1.0` candidate). Not published to npm yet.

## Why it exists

Most wallet kits either stalled on `wagmi` v2 ([RainbowKit](https://github.com/rainbow-me/rainbowkit), [ConnectKit](https://github.com/family/connectkit)), moved to a proprietary license ([Reown AppKit](https://github.com/reown-com/appkit/blob/main/LICENSE.md)), or push their own wallet and telemetry into your app.

`cropskit` takes a simpler approach:

- **One store:** `wagmi` v3 is the only source of truth. No wrapper around `createConfig`, no duplicate state, no extra provider `<div>`.
- **Quiet by default:** zero network requests, zero telemetry, and zero third-party SDK startup until someone clicks to connect.
- **Fixes the hard edge cases:** single-session reload with per-wallet deadlines (so a hung extension can't freeze your app), one-click Disconnect that actually clears every session, `rdns` deduplication so extensions never appear twice, and SSR-safe hydration for Next.js 16, TanStack Start, and Vite.
- **Any wallet, isolated:** browser wallets appear automatically via EIP-6963. WalletConnect, Privy, Dynamic, thirdweb, Para, Safe, and Base Account each live in their own package so unused vendors add zero bytes and zero peer warnings.
- **Easy to style:** `@cropskit/ui` ships a calm light/dark theme inside `@layer cropskit` that picks up your `shadcn/ui` tokens automatically — or reskins in three CSS variables. Prefer owning the markup? Install the source blocks from our `shadcn` registry.
- **Built to test:** `@cropskit/testing` gives you scripted wallets (hung, locked, declined, wrong chain) so humans and coding agents can verify every flow without browser extensions. `@cropskit/dev` and `@cropskit/cli` handle local Anvil/Hardhat wallets and setup checks (`cropskit doctor --json`).

## Numbers

Measured on 24 Dec 2026 on identical Vite + React 19 apps (ConnectKit on React 18) left idle for 10 seconds. Every figure below is the difference over a plain `wagmi` app with no kit; reproduce with `pnpm bench` ([benchmarks/results.json](benchmarks/results.json)).

|                            | cropskit (+ WalletConnect)      | RainbowKit 2.2.11   | ConnectKit 1.9.2    | AppKit 2.0.0                                                            |
| -------------------------- | ------------------------------- | ------------------- | ------------------- | ----------------------------------------------------------------------- |
| Runs on                    | `wagmi` 3, React 19             | `wagmi` 2, React 19 | `wagmi` 2, React 18 | `wagmi` 3, React 19                                                     |
| JS added on load (gz)      | **93 kB** _(88 kB without WC)_  | 568 kB              | 597 kB              | 748 kB                                                                  |
| Total JS it can load (gz)  | **229 kB** _(90 kB without WC)_ | 1,234 kB            | 1,118 kB            | 1,014 kB                                                                |
| Idle requests in 10 s      | **0**                           | 2                   | 45                  | 17                                                                      |
| Packages in `node_modules` | **112** _(37 without WC)_       | 429                 | 488                 | 319                                                                     |
| License                    | **MIT**                         | MIT                 | BSD-2-Clause        | [Proprietary](https://github.com/reown-com/appkit/blob/main/LICENSE.md) |

**Where we don't win:** `@cropskit/ui` ships 5.7 kB of CSS vs RainbowKit's 4.5 kB, and roughly 60 kB of our 88 kB page weight comes from Base UI primitives (the `@cropskit/*` packages themselves are under 18 kB gzipped combined).

## Quickstart

```tsx
import "@cropskit/ui/styles.css";
import { ConnectButton, NetworkSwitcher } from "@cropskit/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createConfig, http, WagmiProvider } from "wagmi";
import { mainnet } from "wagmi/chains";

const config = createConfig({
  chains: [mainnet],
  transports: { [mainnet.id]: http() },
  ssr: true,
});
const queryClient = new QueryClient();

export function App() {
  return (
    <WagmiProvider config={config} reconnectOnMount={false}>
      <QueryClientProvider client={queryClient}>
        <ConnectButton />
        <NetworkSwitcher chainId={mainnet.id} />
      </QueryClientProvider>
    </WagmiProvider>
  );
}
```

Override three variables to match your app (or leave them unset to inherit `shadcn/ui` variables):

```css
:root {
  --cropskit-primary: #096450;
  --cropskit-primary-foreground: #ffffff;
  --cropskit-radius: 6px;
}
```

## Packages

All 13 packages are implemented and verified by `pnpm verify`:

| Package                                                                  | Role                                                                                                                                                                                                          |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@cropskit/core`                                                         | Pure TS state machine, EIP-6963 discovery, deadline reconnect, `/pairing` (QR + `PairingTransport`), `/session`, `/capabilities` (EIP-5792/7677/7702), `/siwe` (`viem/siwe` + Better Auth), `/experimental/*` |
| `@cropskit/react`                                                        | Headless SSR-safe React hooks (`useWallet`, `useWallets`, `useConnectFlow`, `useDisconnectWallet`, `useCapabilities`, `useDelegation`, `useSiwe`)                                                             |
| `@cropskit/ui`                                                           | Accessible light/dark UI on Base UI + `@layer cropskit` CSS, plus copy-in `shadcn` registry blocks in [registry.json](registry.json)                                                                          |
| `@cropskit/walletconnect`                                                | Lazy WalletConnect `PairingTransport` (telemetry off, hover prefetch) + optional 15-wallet mobile deep-link `/catalog`                                                                                        |
| `@cropskit/privy`, `dynamic`, `thirdweb`, `para`, `safe`, `base-account` | Isolated first-party adapters passing the Conformance Suite                                                                                                                                                   |
| `@cropskit/dev`                                                          | Local ephemeral wallet for Anvil and Hardhat                                                                                                                                                                  |
| `@cropskit/testing`                                                      | Deterministic `mockWallet`, Hostile Wallet presets, and `@cropskit/testing/conformance`                                                                                                                       |
| `@cropskit/cli`                                                          | `cropskit dev`, `cropskit doctor --json`, and `cropskit add`                                                                                                                                                  |

Every published package bundles a short `AGENTS.md` (under 8 KiB) so coding agents get version-matched API docs straight from `node_modules`.

## Try it locally

Requires Node 24+ and pnpm (via Corepack).

```sh
pnpm install
pnpm --filter @cropskit/playground dev   # interactive pitch page & live wallet lab
pnpm verify:fast                         # lint, types, unit, browser, size budgets & packed-tarball apps
pnpm test:evals                          # end-to-end CLI, doctor & migration checks
pnpm bench                               # reproduce benchmarks/results.json
```

## Docs & decisions

- [GLOSSARY.md](GLOSSARY.md) — shared domain names
- [NON-GOALS.md](NON-GOALS.md) — what stays out of `cropskit`
- [docs/adr/](docs/adr/) — architecture decisions (0001–0005)
- [CODING_STANDARDS.md](CODING_STANDARDS.md) & [CONTRIBUTING.md](CONTRIBUTING.md) — code bar and DCO sign-off

Licensed under [MIT](LICENSE).

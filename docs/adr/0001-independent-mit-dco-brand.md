# 0001: Independent MIT + DCO community brand (`cropskit`)

On 2026-12-24, we decided to launch **`cropskit`** (`@cropskit/*` on npm, incubating under `technophile-04/cropskit` before graduating to `buidlguidl` or `scaffold-eth`) as an independent, neutral, MIT-licensed Ethereum community library with DCO (no CLA), rather than shipping an internal Scaffold-ETH 2 modal, publishing under `@scaffold-ui/*`, or adopting/forking RainbowKit, Reown AppKit, or ConnectKit.

## Considered Options

- **Adopt Reown AppKit 2.0:** Rejected. Its August 2025 *Reown Community License* is non-sublicensable, assigns derivative-work IP to Reown, requires Reown branding and gateway usage, caps free use at 500 MAU / 2.5M monthly RPC calls (with a 10-domain ToS cap), and hard-codes un-disableable telemetry (`EventsController.ts`). Incompatible with an MIT open-source starter kit and CROPS values.
- **Wait for ConnectKit 2.0:** Rejected. Still unpublished for `wagmi` v3 as of 2026-12-24, revived under Aave (promoting Aave Account — same single-vendor incentive structure that stalled RainbowKit), ships `styled-components` + `framer-motion`, creates a hidden internal `createConfig` causing chain-reset and hook-order bugs, and fails to connect custom connectors as shipped.
- **Fork RainbowKit:** Rejected. Stalled since May 2026 (`2.2.11`), bundles 10.3 MB unpacked of perishable wallet registries, Vanilla Extract CSS, and `wagmi` v2 coupling. Maintaining a fork costs more than building cleanly from first principles.
- **Bake into Scaffold-ETH 2 or publish under `@scaffold-ui/*`:** Rejected. A starter-kit brand signals coupling to SE-2's old DaisyUI stack and deters production teams, competing scaffolds, and vendors (Privy, Dynamic, thirdweb, Para) from adopting or co-maintaining it.

## Consequences

- `cropskit` is designed from day one for *all* Ethereum apps; Scaffold-ETH 2 adopts it as flagship launch consumer #1 without gating `cropskit` v0.1 on legacy `burner-connector` or `@scaffold-ui/*` plumbing.
- Using **MIT + DCO (no CLA)** keeps copyright distributed across contributors, making a future Reown-style proprietary relicense structurally infeasible.
- Requires standing up a dedicated repo, npm org `@cropskit`, and independent release/CI pipeline.

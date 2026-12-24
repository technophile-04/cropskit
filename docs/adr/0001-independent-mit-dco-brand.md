# 0001: Launch `cropskit` as an independent MIT library

**Decision (2026-12-24):** Build **`cropskit`** (`@cropskit/*`) as a standalone, MIT-licensed wallet connection library with DCO sign-off (no CLA). Incubate under `technophile-04/cropskit`, then move to `buidlguidl` or `scaffold-eth` when ready.

## Why not the alternatives

- **Reown AppKit 2.0:** Proprietary license (non-sublicensable, assigns derivative IP to Reown, requires Reown branding and gateway, 500 MAU / 2.5M RPC free cap, 10-domain ToS cap) plus telemetry that cannot be fully disabled. Doesn't fit an MIT starter kit or Ethereum values.
- **ConnectKit 2.0:** Still unpublished for `wagmi` v3, backed by Aave to promote Aave Account, bundles `styled-components` + `framer-motion`, hides its own `createConfig`, and breaks custom connectors out of the box.
- **Fork RainbowKit:** Stalled since May 2026 (`2.2.11`), coupled to `wagmi` v2, Vanilla Extract, and a 10 MB wallet catalog. Maintaining a fork costs more than starting clean.
- **Keep it inside Scaffold-ETH 2 (`@scaffold-ui/*`):** A starter-kit brand signals DaisyUI coupling and makes production apps, other starters, and wallet vendors reluctant to adopt or contribute.

## What this changes

- `cropskit` is built for any Ethereum app, with zero Scaffold-ETH or `burner-connector` assumptions in core. Scaffold-ETH 2 adopts it downstream.
- MIT + DCO keeps copyright distributed across contributors, so no single company can relicense it later.
- We own a dedicated repo, npm scope (`@cropskit/*`), and release pipeline.

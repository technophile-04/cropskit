# 0003: Build `@cropskit/ui` on Base UI, shadcn CSS tokens, and a `shadcn` Registry

**Decision:** Ship `@cropskit/ui` as a standalone design system built on **Base UI** overlays and **shadcn/ui** CSS variables inside a static `@layer cropskit` stylesheet, plus an official **`shadcn` Registry** (`npx shadcn add ...`) for apps that want to own the component source.

Default theme: clean light/dark **ethereum.org / Ethevals** palette with crisp **`0px` square geometry** and a subtle 45° cut-corner accent on disconnected primary CTAs (when standalone; automatically inheriting a host `shadcn/ui` app's `--radius` when defined) — completely decoupled from Scaffold-ETH 2's DaisyUI styling.

## Why not the alternatives

- **DaisyUI / SE-2 styling:** Ties the library to an older starter-kit look and fights modern Tailwind/shadcn apps.
- **CSS-in-JS (`styled-components`, Emotion) or Shadow DOM:** Breaks strict Content Security Policies (requires `unsafe-inline`), bloats bundles, and makes styling overrides painful.
- **Hand-rolled dialogs and tokens:** Re-introduces focus-trap and accessibility bugs and produces uneven visual polish.

## What this changes

- Drop-in `<ConnectButton />` looks crisp out of the box in any React, Next.js, or Vite app — zero runtime `<style>` tags, zero wrapper `<div>`, strict CSP safe.
- First-class inline surfaces (**`<ConnectPanel />`** and **`<AccountPanel />`**) share the exact internal views, state machine, and `data-slot` CSS contract with `<ConnectModal />` and `<AccountPopover />` (without backdrop, focus-trap, or scroll-lock), supporting embedded `/login` or account-settings pages as well as docs previews, `/lab`, and the homepage playground from one source of truth (mirrored in `registry/`).
- Every color, surface, border, radius, and font is a plain CSS variable, so host apps re-skin it cleanly (and `shadcn/ui` apps inherit their theme and `--radius` automatically).
- `@cropskit/ui` imports only public exports from `@cropskit/core` and `@cropskit/react`, proving any app can build a custom header or headless layout (such as a command palette) with the exact same power.
- Stable `data-slot` / `data-state` attributes make CSS overrides and Playwright/`ardia` tests straightforward.

*(Amended 2026-12-25: switched standalone default geometry to crisp `0px` square/cut-corner matching the `cropskit` brand aesthetic while preserving `--radius` inheritance, and added first-class inline `<ConnectPanel />` / `<AccountPanel />` surfaces.)*

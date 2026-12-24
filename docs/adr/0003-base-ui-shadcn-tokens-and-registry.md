# 0003: Mature standalone UI on Base UI, shadcn semantic CSS tokens, and official `shadcn` Registry

We decided to build `@cropskit/ui` as a **mature, standalone design system** decoupled completely from Scaffold-ETH 2's DaisyUI styling, grounded in **Base UI** accessible overlays and **shadcn/ui**'s human-curated visual language and semantic CSS token contract (`--background`, `--foreground`, `--popover`, `--muted`, `--primary`, `--border`, `--destructive`, `--radius`) inside a static named `@layer`, shipped both as a zero-config drop-in package (`@cropskit/ui`) and as an official copy-in **`shadcn` Registry** (`npx shadcn add ...`).

## Considered Options

- **Design around Scaffold-ETH 2's DaisyUI v5 tokens/classes:** Rejected. Couples the library's aesthetic to an older starter-kit design system and prevents broad ecosystem adoption across Tailwind/shadcn/Next.js apps.
- **Runtime CSS-in-JS (`styled-components` / Emotion) or Shadow DOM Web Components (Lit):** Rejected. Breaks strict CSP without `unsafe-inline` (`rainbowkit#2284`, `appkit#4987`), adds runtime bundle bloat, fights Tailwind v4 cascade layers, and makes app-level customization brittle.
- **Hand-rolling bespoke dialogs/focus traps or AI-generated visual tokens from scratch:** Rejected. Re-introduces accessibility bugs (`rainbowkit#2700`, `connectkit#520`) and subtle visual drift; riding on human-curated Base UI + shadcn foundations preserves taste and accessibility rigor.

## Consequences

- `@cropskit/ui` ships an intentional **ethereum.org / Ethevals** default light/dark aesthetic (clean architectural neutrals, restrained Ethereum accent, editorial clarity) that works out of the box in any React/Next.js/Vite app with zero runtime style injection, zero wrapper `<div>`, and strict CSP compliance — while exposing every color, surface, border, radius, and font as overridable semantic CSS variables so any host app gets maximum customization without fighting specificity.
- Apps already using `shadcn/ui` inherit their exact theme automatically and can eject any surface into app-owned source via the `shadcn` Registry while keeping behavioral updates in `@cropskit/core` and `@cropskit/react`.
- Every UI surface publishes a stable semantic DOM contract (`data-slot`, `data-state`, `data-view`, `data-group`, `data-availability`, `data-network-status`, `data-error-code`) for trivial CSS overrides and deterministic Playwright / `ardia` E2E tests.
- `@cropskit/ui` is strictly constrained to import only public exports from `@cropskit/core` and `@cropskit/react`, proving custom headers (like SE-2's) can rebuild or compose any piece with the exact same power.

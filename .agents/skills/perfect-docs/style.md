# Style

Write direct, authoritative TypeScript and Ethereum engineering prose, builder to builder, closer to Viem and Stripe documentation than to a primer or marketing page. Let sentence rhythm vary naturally by joining related ideas with subordinate clauses (`because`, `so`, `while`, `unless`, `although`) instead of chopping every thought into staccato fragments.

## Architectural & prose register

- **Use exact domain terms.** Name concepts with the terms in `GLOSSARY.md`, spelled and cased identically everywhere, with one meaning per term. Learn builds its narrative from those concepts without mirroring the glossary one-for-one. The homepage is the exception: its readers have yet to meet those terms, so use plain builder wording there (a burner wallet, a wallet that hangs or rejects). A name under _Avoid_, such as the retired "Hostile Wallet", is wrong on every page.
- **Name technical mechanisms plainly.** Use concrete engineering nouns (`headless`, `QR code`, `non-interactive`, `static analysis`, `hydration mismatch`, `reverse-DNS identifier`) rather than figurative stand-ins, metaphors, or cutesy riddles.
- **Write concrete headings.** Title sections with the engineering mechanism, invariant, or task the reader is looking up, never clever puzzles or defensive complaints about other tools.
- **Avoid awkward `"X of Y"` genitives.** Prefer natural English possessives or compound nouns (`cropskit provider`, `every cropskit Wallet`, `last-used Wallet`, `SDK license`) over stiff constructions like `"the provider of cropskit"` or `"the wallet of the last visit"`.
- **Keep framing proportional.** Architectural positioning (solid core, replaceable surface, verification perimeter) belongs primarily in `Introduction` and `Architecture`; every other page states behavior and tradeoffs plainly without hype or competitor comparisons.

## The style review

An agent reviews every changed page against this file, the problem-first arc in [`learn.md`](learn.md), and the one-home rule in [`SKILL.md`](SKILL.md). Each finding names the line and the rule. The review covers what no automated check can judge:

- staccato prose that breaks cause and effect into disconnected short sentences;
- awkward `"X of Y"` genitives, figurative stand-ins, riddle headings, or hedging;
- a term used outside its glossary sense, or a synonym where the glossary defines a term;
- a fact restated where it should link to its home;
- a section that skips the failure mode or design problem, or a forward mention a better ordering would remove.

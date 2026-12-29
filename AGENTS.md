# cropskit

MIT wallet-connection library for Ethereum apps: `wagmi` v3 + `viem` v2 is the sole store, and every **Wallet** is a standard `wagmi` connector.

## Commands

Inner loop, run after every edit (no build needed, about a second):

```sh
pnpm fix     # format, autofix, type-aware lint, typecheck
pnpm test    # unit + guardrail tests; one file: pnpm test <name>
pnpm check:react  # after editing a React package or an app: fails on any React Doctor finding
pnpm check:docs   # after editing a docs page, a demo in docs-demos or a public export: examples, previews, coverage, links, URLs, prose
pnpm test:ui # after editing ui, a style or the playground: real Chromium, with axe and a strict CSP
```

Finish gate, run before calling work done. Done means it exits 0:

```sh
pnpm verify       # all of the above, check:pack, check:size, then real apps built from packed tarballs
pnpm verify:fast  # the same checks side by side after one build; if one fails, repeat it by itself
```

After editing `cli`, a guide or a skill, also run `pnpm test:evals`. It follows them step by step in fresh apps, with the packed tarballs behind a local npm registry.

`pnpm bench` compares the packed packages with other wallet kits and writes `benchmarks/results.json`. Quote sizes and counts from that file only.

To repeat one gate without packing again: `pnpm built:pack`, `pnpm built:size` or `pnpm built:tarball -t Vite`.

Commit with `git commit -s`. CI rejects commits without a DCO sign-off.

## Layers

`core` ← `react` ← `ui`. The adapters, `dev` and `testing` depend on `core` only. `ui` uses only what `core` and `react` export publicly, so any app can rebuild it. `cli` is a command that no app imports.

## Before you write

- **Naming anything** (types, tests, docs, UI copy): use the terms in [GLOSSARY.md](GLOSSARY.md), and avoid the ones it lists under _Avoid_.
- **Changing state, connectors, pairing, styling or EIP support**: read the matching decision in [docs/adr/](docs/adr/). To depart from one, write a new ADR.
- **Changing the docs site** (a page, an example, or a public export it covers): follow the [`perfect-docs`](.agents/skills/perfect-docs/SKILL.md) skill.
- **Adding a feature or dependency**: check it against [NON-GOALS.md](NON-GOALS.md).
- **Designing an interface, or reviewing a diff**: apply [CODING_STANDARDS.md](CODING_STANDARDS.md).

## Workflow

Every ticket runs [Matt Pocock's loop](https://github.com/mattpocock/skills), one skill per stage:

1. **`tdd`**: red, then green, one vertical slice at a time, testing through public exports.
2. **`code-review`**: two separate passes, Standards (against `CODING_STANDARDS.md`) and Spec (against the ticket).
3. **`retro`**: turn each mistake into the cheapest thing that stops it recurring: a lint rule or guardrail test first, a line in `CODING_STANDARDS.md` for judgement calls, a pointer here last.

## Things the config won't tell you

- **Two export maps.** `exports` points at `src`, so imports resolve without a build, and pnpm swaps in `publishConfig.exports`, at `dist`, when packing. A new entry point also needs its source file in `pack.entry` in `vite.config.ts`, and a budget in `scripts/check-size.ts`.
- **`core` gets its environment injected.** The `cropskit/no-ambient-env` lint rule keeps browser globals and the clock in `packages/core/src/env-browser.ts`, so everything else runs deterministically in Node.
- **`vp` is the toolchain.** It bundles Oxlint, Oxfmt, tsdown and Vitest. Import test helpers from `vite-plus/test` and lint-plugin helpers from `vite-plus/lint/plugins`.
- **wagmi's own type errors are expected.** `scripts/check-types.ts` runs with `skipLibCheck: false` and tolerates errors only from the packages it names. Any other error is ours to fix.
- **`tsconfig.lib-check.json` is `tsconfig.json` without the vendor adapters,** whose SDKs ship broken declarations. Only `pnpm built:pack` uses it; `vp check` still covers the adapters.
- **Tarball fixtures are standalone apps.** The projects in `tests/tarball/fixtures` are copied out of the repo and install the packed tarball. They pin exact versions, and list only what a real app would. Each gets `shared/wallet.tsx`, and headless Chromium connects, reloads and disconnects in it. One app: `pnpm test:tarball -t Vite`.
- **See the UI before you call it done.** `pnpm playground` can start every wallet bug, and `/?lab` adds a shortcut to every view. `node scripts/shoot-playground.ts` takes a picture of each, and `node scripts/verify-ardia.mjs` tries it with real wallet extensions.
- **The docs site is `apps/web`,** and `pnpm --filter @cropskit/web dev` starts it. Its `build` ends with `scripts/check-site.ts`, which fails on a page that is missing or cut off, and on a heading that is rendered twice, not at all, or under an anchor that `docs-urls.json` lacks. Every example is typechecked, and every public export has an entry in Reference. `node scripts/check-docs.ts --fix` links the exports that a page mentions. `pnpm docs:urls` records new URLs, and a URL that goes away needs a line in `apps/web/docs-redirects.json`.
- **Every TypeScript block on the site has types on hover.** `apps/web/src/lib/twoslash.ts` compiles it as `check:docs` does, and a type error fails the build. `notwoslash` on the fence opts out. `// [!code focus]` dims the other lines, `// [!fold]` hides lines, and a signature of ten lines or more folds by itself. Agents get none of these marks: `apps/web/src/lib/notations.ts` strips them. The results are cached by the packages' source, so restart the dev server after editing a package.
- **A preview shows the code that it wraps.** `<ExamplePreview demo="…">` goes around one checked block, and its live part is in `apps/web/src/components/docs-demos`. It adds no fact of its own, because Markdown for agents leaves it out. A block that also runs comes from its file through `<include lang="tsx">`. Beside a hook or a helper, the live part may be the ui surface built on it. `check:docs` fails if the two give a component of `@cropskit/ui` different props. A demo that needs an app runs in a `Sandbox` from `apps/web/src/lib/sandbox`, where `sandboxConfig` keeps it off the network and out of storage, and `hearOnly` keeps out the visitor's extensions. The homepage also runs the visitor's own wallet in one, with neither.
- **The registry blocks are copies.** `registry/*.tsx` restates the ui for shadcn apps, on the same hooks. Change a slot or behavior in one, then in the other. The docs site builds `/r/{name}.json` for the shadcn CLI from `registry.json`.
- **Error text has one source.** Edit the catalog in `packages/core/src/errors.ts`, then run `pnpm test error-docs -u` to regenerate `packages/core/docs/errors.md`.
- **The guides are the source of what `cropskit add` prints.** After editing a snippet or an install line in `packages/*/AGENTS.md`, run `pnpm test recipes -u`.
- **Test against Mock Wallets.** `@cropskit/testing` has a preset for each failure we know of. Every adapter also runs its Conformance Suite. For WalletConnect, `packages/walletconnect/test/browser.ts` runs the real SDK against an in-memory relay, with a second client as the phone.
- **React needs both `ssr: true` and `reconnectOnMount={false}`.** [packages/react/AGENTS.md](packages/react/AGENTS.md) says why. Tests get them from `Providers` in `packages/react/test/app.tsx`.
- **Guardrails are tested too.** When you change a script or lint rule, first add a case to `tests/guardrails` that fails.

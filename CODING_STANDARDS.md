# Coding standards

Judgement calls for authors and reviewers. Anything a tool can decide lives in the tool: if you catch yourself writing a mechanical rule here, make it a lint rule or a guardrail test instead.

## Interfaces

- **Deep modules.** A small interface over a lot of behaviour. If deleting a module would only move its lines into its one caller, inline it.
- **One way to do each thing.** A new export must not overlap an existing one. Extend or replace it.
- **States are discriminated unions.** Model what can happen as named states, so impossible combinations can't be written. Two booleans that are never both true are a union.
- **Options and exports earn their place.** Add one when a second real caller needs different behaviour. Until then, choose the default.
- **A seam needs two adapters.** One implementation behind an interface is indirection. The exceptions are the seams an ADR names.

## Behaviour

- **`wagmi` is the only store.** Derive connection state from it at read time. A cached copy is a second store, whatever it is called.
- **Nothing happens before intent.** Importing, rendering or restoring makes no network request, starts no SDK and opens no wallet UI until the user acts or a stored session exists.
- **Every wait can end.** Anything that waits on a wallet, SDK or relay has a deadline and can be cancelled, and a late result can't overwrite newer state.
- **Errors tell the reader what to do next.** Name the cause and the fix. Keep the original error as `cause`.
- **Trust behaviour over labels.** Ask a wallet what it supports. Its name and self-reported flags are for display.

## Dependencies

- A runtime dependency in `core` needs an ADR.
- An adapter's vendor SDK is a peer dependency of that adapter alone.
- Draft and Review ERCs stay under `/experimental`, even when they look stable.

## Tests

- Test through public exports, and assert what a user or caller could observe.
- Expected values come from the spec, an EIP or a worked example, never from repeating the implementation's arithmetic.
- Fake only what we don't control: wallets, vendor SDKs, the clock and the network. A fake's behaviour comes from the real thing's docs or a recording.
- Run an invariant through every way in: each prop, hook or component that reaches it.
- Before trusting a new test, see it fail for the reason it names.

## Comments

- Explain why: the constraint, the upstream bug, the EIP clause. If a comment explains what, rename something.
- A workaround names what would let us delete it.

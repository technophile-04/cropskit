# Examples

The docs are code-heavy. Every example is concise: it shows the problem it solves and nothing else.

## Folds

Lines that are not the point (imports, setup, types the reader has met) are folded, not deleted. The reader sees the point and can expand the rest. The full example, folds included, is what the examples check compiles.

## Focus

When a few lines are the point and the rest is setup that the reader still needs to see, mark those lines as the **focus** and the site quiets the others. Use it only where setup surrounds the point. An example that is all point has no focus.

## The examples check

Every code block is checked in CI by the project's own compiler or type checker, against the current source. A rename in the code then fails the docs build, not the reader.

A code block meets the check in one of two ways:

- **Checked in place**: the docs tool extracts the block and checks it.
- **Included from a file**: the block is a region of a real file in the repo that is already checked or tested.

Checking is the requirement; running is a bonus. An example that also runs, doctest-style, is welcome.

The only blocks the check skips are blocks explicitly marked as not code: shell commands, program output, pseudo-code. The mark is explicit on each block.

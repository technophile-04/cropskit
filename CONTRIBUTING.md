# Contributing to cropskit

You need Node 24 or newer, with [Corepack](https://github.com/nodejs/corepack) enabled so that you get the pinned pnpm version.

```sh
pnpm install
pnpm fix      # format, lint and typecheck
pnpm test     # unit and guardrail tests
pnpm verify   # everything CI runs; do this before opening a pull request
```

Before a large change, read [NON-GOALS.md](NON-GOALS.md) and the decisions in [docs/adr/](docs/adr/), and open an issue. [CODING_STANDARDS.md](CODING_STANDARDS.md) is what reviewers look for.

## Sign your commits off

cropskit uses the [Developer Certificate of Origin](https://developercertificate.org/) (DCO). There is no CLA: you keep the copyright to your work and license it under [MIT](LICENSE) like everyone else. Because copyright stays spread across contributors, nobody can relicense the project alone.

By signing off, you certify that you have the right to submit the change under that license. Add the sign-off with `-s`:

```sh
git commit -s -m "fix: cancel a stale connection attempt"
```

This adds a line that must match the commit's author email:

```
Signed-off-by: Ada Lovelace <ada@example.com>
```

Forgot? `git rebase --signoff main` adds it to every commit on your branch. CI checks each commit in a pull request.

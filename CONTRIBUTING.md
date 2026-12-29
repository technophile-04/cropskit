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

## Release

All packages share one version. In a pull request, set it in every `packages/*/package.json`, move the `@cropskit/*` ranges in [registry.json](registry.json) to it, and describe the release in [CHANGELOG.md](CHANGELOG.md). `pnpm test` fails if one of them is missing.

After the merge, tag that commit on `main` and push the tag:

```sh
git tag v0.1.0
git push origin v0.1.0
```

The [Release workflow](.github/workflows/release.yml) checks the packages, publishes them to npm and creates the GitHub Release. To rehearse it, start it by hand from any branch. If it stops halfway, start it by hand from the tag with `dry_run` off, and it publishes what is missing.

npm accepts the workflow through [Trusted Publishing](https://docs.npmjs.com/trusted-publishers), which each package has to allow for `release.yml`, with direct publishing turned on. Set it up right before a release, because npm drops a new setting that no publish has used within two days.

A package that is not on npm yet has no such setting, which is the case for all of them at `0.1.0`. That one release needs an `NPM_TOKEN` secret: a [granular access token](https://docs.npmjs.com/creating-and-viewing-access-tokens) that can read and write packages of the `@cropskit` scope (publish and stage), and bypasses two-factor authentication. Delete the secret and revoke the token once Trusted Publishing is set up.

npm stops direct publishing with such tokens in January 2027. After that, publish a new package's first version from your own machine, at the commit you are about to tag. The workflow then skips it:

```sh
npm login
pnpm build
pnpm -r publish --access public
```

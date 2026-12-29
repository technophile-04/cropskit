# @cropskit/cli

Doctor and local-chain CLI for cropskit apps.

It asks no questions and can answer in JSON, so scripts and coding agents can run it.

## Install

```sh
npm install -D @cropskit/cli
```

## Usage

Or run it without installing:

```sh
npx @cropskit/cli doctor --json
```

- `cropskit doctor` checks the app's `wagmi` setup without running its code, and says how to fix each finding.
- `cropskit add <adapter|ui>` installs a package and prints the code that wires it up. In an app with a `components.json`, `cropskit add ui` has the shadcn CLI copy the editable source into the app instead.
- `cropskit dev status`, `cropskit dev accounts` and `cropskit dev reset` inspect a local Anvil or Hardhat chain and start it over.
- `cropskit dev fund --address <address>` adds ETH to an account, and `cropskit dev impersonate --address <address>` lets the chain send transactions for it without its key.

## Documentation

- [`@cropskit/cli` reference](https://cropskit.vercel.app/docs/reference/cli)
- [AGENTS.md](https://github.com/technophile-04/cropskit/blob/main/packages/cli/AGENTS.md), the guide for coding agents, which the package also ships for its own version

## License

[MIT](https://github.com/technophile-04/cropskit/blob/main/packages/cli/LICENSE).

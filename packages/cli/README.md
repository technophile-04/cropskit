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
- `cropskit add <adapter|ui>` installs a package and prints the code that wires it up.
- `cropskit dev status`, `cropskit dev accounts`, `cropskit dev fund`, `cropskit dev impersonate` and `cropskit dev reset` drive a local Anvil or Hardhat chain.

## Documentation

- [`@cropskit/cli` reference](https://cropskit.vercel.app/docs/reference/cli)
- [AGENTS.md](AGENTS.md), a guide for coding agents that matches the installed version

## License

[MIT](LICENSE).

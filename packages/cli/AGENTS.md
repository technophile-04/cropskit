# @cropskit/cli

Sets up, checks and drives the wallet side of an app from a terminal. It asks no questions, so scripts and coding agents can run it.

```sh
npx @cropskit/cli doctor --json
```

Installed with `pnpm add -D @cropskit/cli`, the command is `cropskit`. `cropskit --help` lists every option.

## Output

With `--json`, stdout is one JSON value, whatever happens. It has `schemaVersion: 1` and `ok`. The exit code is 0 if all is well, 1 if something is wrong, and 2 if the command was not understood. A command that could not do its work prints this:

```json
{
  "schemaVersion": 1,
  "ok": false,
  "error": {
    "code": "E_NODE_UNREACHABLE",
    "message": "Nothing answers at http://127.0.0.1:8545.",
    "remediation": "Start `anvil` or `npx hardhat node`, or pass the URL of a running one with --rpc.",
    "cause": "connect ECONNREFUSED 127.0.0.1:8545"
  }
}
```

`cause` is there only if something else failed first. The codes are `E_USAGE`, `E_NODE_UNREACHABLE`, `E_NODE_TIMEOUT` (it runs, but does not answer in time), `E_NOT_LOCAL_NODE`, `E_RESET_UNSUPPORTED`, `E_RPC_FAILED`, `E_NOT_A_PROJECT`, `E_MANIFEST_INVALID` (a broken `package.json`), `E_INSTALL_FAILED` and `E_UNEXPECTED`.

`--version --json` answers with `version`, and `--help --json` with `help`.

## Doctor

`cropskit doctor` reads `package.json` and the source files of the app, and runs none of it. Each of its `findings` has `code`, `severity`, `file`, `message` and `fix`. Follow `fix`, then run it again until `findings` is empty. Only an `error` makes it exit with 1.

- `D_PEER_MISSING`, `D_PEER_VERSION`: `wagmi`, `viem`, React Query or React is absent, or another major than cropskit needs.
- `D_RECONNECT_ON_MOUNT`: a `<WagmiProvider>` without `reconnectOnMount={false}`.
- `D_SSR_FLAG`: a `createConfig` without `ssr: true`, which apps without a server need too.
- `D_LEFTOVER_PACKAGE`, `D_LEFTOVER_IMPORT`: RainbowKit is still there. Follow [skills/migrate-rainbowkit/SKILL.md](skills/migrate-rainbowkit/SKILL.md).
- `D_EAGER_WALLETCONNECT`: the WalletConnect SDK loads for every visitor.
- `D_SERVER_IMPORT`: a file that the server runs imports `@cropskit/core` instead of `@cropskit/core/config`.
- `D_DUPLICATE_INJECTED`: two connectors for the same browser extension.
- `D_STYLES_MISSING`: `@cropskit/ui` without its stylesheet.
- `D_STYLES_OVERRIDDEN`: a `*` rule outside every `@layer`, which wins over the styles of `@cropskit/ui`.
- `D_LAYER_ORDER`: Tailwind without a place for the layer of `@cropskit/ui`, so its reset can win.
- `D_CSP_UNSAFE_INLINE`: a Content Security Policy whose `script-src` runs every inline script.
- `D_UNREADABLE`: a file with a syntax error, which it could not check.

It judges only what is plain to see. A config whose options come from another file, or from a spread, passes.

## Add

`cropskit add <adapter|ui>` installs a package with the app's own package manager and prints the code to wire it up, as `wiring`. An app without `wagmi` also gets `setup`, the config and providers to put around it. The adapters are `walletconnect`, `privy`, `dynamic`, `thirdweb`, `para`, `safe`, `base-account` and `dev`. With `--dry-run` it installs nothing.

`cropskit add ui` installs `@cropskit/ui`. In an app with a `components.json` it runs `npx shadcn@latest add` instead, which copies the source into the app.

## Local chain

Works with Anvil and Hardhat, at `--rpc <url>` or `http://127.0.0.1:8545`. Balances are strings, in ETH.

- `cropskit dev status --address <address>`: the node, its chain and block, and the account's balance. `--address` is optional.
- `cropskit dev accounts`: who the node can send for.
- `cropskit dev fund --address <address> --amount <eth>`: adds to the balance. `--amount` is 10 by default. A new Dev Wallet needs this first.
- `cropskit dev impersonate --address <address>`: the node then accepts transactions from this account without its key. In the app, use `devWallet({ impersonateAddress })` from `@cropskit/dev`.
- `cropskit dev reset`: starts the chain over, and deployed contracts are gone. A forked Anvil stays forked. Hardhat 3 and a forked Hardhat cannot do it, and answer `E_RESET_UNSUPPORTED`.
- `cropskit dev reset --address <address>`: stops impersonating one account and empties it. The chain stays.

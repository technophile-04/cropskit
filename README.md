# cropskit

An MIT-licensed wallet-connection library for Ethereum apps, built directly on `wagmi` v3 and `viem` v2: no vendor lock-in, no telemetry, no second store.

> **Status:** pre-release. Nothing is published to npm yet.

## Packages

| Package                                                                  | What it is                                          |
| ------------------------------------------------------------------------ | --------------------------------------------------- |
| `@cropskit/core`                                                         | Headless, zero-dependency core                      |
| `@cropskit/react`                                                        | Headless React hooks                                |
| `@cropskit/ui`                                                           | Drop-in UI built on the public hooks                |
| `@cropskit/testing`                                                      | Hostile Wallet and Conformance Suite                |
| `@cropskit/dev`                                                          | Dev Wallet for local Hardhat and Anvil chains       |
| `@cropskit/cli`                                                          | Setup doctor and local-chain CLI                    |
| `@cropskit/walletconnect`                                                | WalletConnect Pairing Transport                     |
| `@cropskit/privy`, `dynamic`, `thirdweb`, `para`, `safe`, `base-account` | One adapter per vendor, each isolated from the rest |

`core` and `testing` have code so far. The other packages are empty shells.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) to get set up, [GLOSSARY.md](GLOSSARY.md) for the vocabulary, and [docs/adr/](docs/adr/) for why things are the way they are. Licensed under [MIT](LICENSE).

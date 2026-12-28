# cropskit

The modern wallet kit for Ethereum. Customizable UI you can own, EIP-native reliability on wagmi and viem, and agent-friendly local tooling. MIT.

> **Pre-release** · The `0.1.0` candidates have yet to ship to npm.

## Quickstart

Requires `wagmi ^3`, `viem ^2`, `react >=19`, `react-dom >=19` and `@tanstack/react-query >=5`. See the [framework quick starts](https://cropskit.vercel.app/docs#start) for setup.

```tsx
import "@cropskit/ui/styles.css";
import { ConnectButton } from "@cropskit/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createConfig, http, WagmiProvider } from "wagmi";
import { mainnet } from "wagmi/chains";

const config = createConfig({
  chains: [mainnet],
  transports: { [mainnet.id]: http() },
  ssr: true,
});
const queryClient = new QueryClient();

export function App() {
  return (
    <WagmiProvider config={config} reconnectOnMount={false}>
      <QueryClientProvider client={queryClient}>
        <ConnectButton />
      </QueryClientProvider>
    </WagmiProvider>
  );
}
```

## Why `cropskit`

- **Own the UI.** When a theme override can’t change the layout, copy the component source from the shadcn registry or use the same headless hooks. The drop-in components inherit shadcn/ui tokens through `@layer cropskit` and work under a strict style CSP.
- **Test without extension prompts.** Manual approvals stall CI. The built-in local burner wallet, `devWallet`, auto-approves on Anvil and Hardhat. Use `cropskit dev` to fund or impersonate accounts, `cropskit doctor --json` to check config, and Hostile Wallets (scripted wallets that misbehave on purpose) to reproduce hangs or rejections.
- **Keep the header and transaction form in sync.** A cached address can outlive a connection, so both read one `wagmi` store. A Session Connector wraps a Wallet Session through the [EIP-1193](https://eips.ethereum.org/EIPS/eip-1193) Ethereum provider interface, letting you add email login without replacing browser or mobile connectors.
- **Bound the wait on reload.** One unresponsive extension can stall a reload. cropskit deduplicates [EIP-6963](https://eips.ethereum.org/EIPS/eip-6963) browser wallet announcements. After Discovery, it reopens only the last-used Wallet by default, with a three-second deadline per Wallet. Disconnect clears every session so a different wallet can’t reconnect on refresh.
- **Keep first visits quiet.** Rendering a connect button can start SDKs and relay sockets. With no saved session, cropskit makes zero network requests on load and waits for user intent to start pairing.

[Wallet capabilities and sign-in](https://cropskit.vercel.app/docs/learn/capabilities-and-siwe) cover [EIP-5792](https://eips.ethereum.org/EIPS/eip-5792) atomic call batches, [ERC-7677](https://eips.ethereum.org/EIPS/eip-7677) paymaster sponsorship, [EIP-7702](https://eips.ethereum.org/EIPS/eip-7702) delegation checks and [ERC-4361](https://eips.ethereum.org/EIPS/eip-4361) Sign-In with Ethereum.

## Packages

| Package                                                                  | Role                                                                                                                                                                  |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@cropskit/core`                                                         | Discovery, connection attempts, bounded restore, `/pairing`, `/session`, `/capabilities`, `/siwe` and `/experimental/*`                                               |
| `@cropskit/react`                                                        | Headless SSR-safe React hooks (`useWallet`, `useWallets`, `useConnectFlow`, `useNetworkSwitch`, `useDisconnectWallet`, `useCapabilities`, `useDelegation`, `useSiwe`) |
| `@cropskit/ui`                                                           | Accessible light/dark UI on Base UI + `@layer cropskit` CSS, plus copy-in `shadcn` registry blocks in [registry.json](registry.json)                                  |
| `@cropskit/walletconnect`                                                | Lazy WalletConnect `PairingTransport` (telemetry off, hover prefetch) + optional 15-wallet mobile deep-link `/catalog`                                                |
| `@cropskit/privy`, `dynamic`, `thirdweb`, `para`, `safe`, `base-account` | Isolated first-party adapters passing the Conformance Suite                                                                                                           |
| `@cropskit/dev`                                                          | Built-in local burner wallet for Anvil and Hardhat (`devWallet`)                                                                                                      |
| `@cropskit/testing`                                                      | Deterministic `mockWallet`, Hostile Wallet presets, and `@cropskit/testing/conformance`                                                                               |
| `@cropskit/cli`                                                          | `cropskit dev`, `cropskit doctor --json`, and `cropskit add`                                                                                                          |

Each of the 13 packages bundles a version-matched `AGENTS.md`. Agents can run `cropskit doctor --json` and read the [docs index](https://cropskit.vercel.app/llms.txt) or [full Markdown docs](https://cropskit.vercel.app/llms-full.txt).

## Compare & Benchmarks

[Compare & Benchmarks](https://cropskit.vercel.app/docs/guides/benchmarks) shows integration choices, initial JavaScript and each host contacted before Connect.
Run `pnpm bench` to reproduce [the measurements](benchmarks/results.json).

## Try it locally

Requires Node 24+ and pnpm (via Corepack).

```sh
pnpm install
pnpm --filter @cropskit/playground dev   # interactive wallet playground and lab
pnpm verify:fast                         # lint, types, unit, browser, size budgets & packed-tarball apps
pnpm test:evals                          # end-to-end CLI, doctor & migration checks
pnpm bench                               # reproduce benchmarks/results.json
```

## Docs & decisions

- [GLOSSARY.md](GLOSSARY.md) defines the shared domain terms.
- [NON-GOALS.md](NON-GOALS.md) explains what stays out of `cropskit`.
- [docs/adr/](docs/adr/) records architecture decisions (0001–0005).
- [CODING_STANDARDS.md](CODING_STANDARDS.md) and [CONTRIBUTING.md](CONTRIBUTING.md) cover code standards and DCO sign-off.

Licensed under [MIT](LICENSE).

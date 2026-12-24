# @cropskit/safe

Connects an app that is open in Safe, as a Safe App, to that Safe.

```sh
pnpm add @cropskit/safe @cropskit/core @safe-global/safe-apps-sdk @safe-global/safe-apps-provider
```

```ts
import { safeWallet } from "@cropskit/safe";
import { createConfig, http } from "wagmi";
import { mainnet } from "wagmi/chains";

export const config = createConfig({
  chains: [mainnet],
  connectors: [safeWallet()],
  ssr: true,
  transports: { [mainnet.id]: http() },
});
```

- `allowedDomains`: which sites may answer as Safe. By default only `https://app.safe.global`. To support a self-hosted Safe website, list its origin and Safe's own, such as `[/^https:\/\/app\.safe\.global$/, /^https:\/\/safe\.example\.org$/]`. Anchor the patterns with `^` and `$`, and never allow every site: any page can embed the app and claim to be a Safe.
- `timeoutMs`: how long Safe may take to answer. Defaults to 1500.
- Safe opens your app in an iframe. Serve `manifest.json` with CORS headers, and do not forbid framing by `https://app.safe.global`.

## What it does

- In Safe, the app connects by itself. On any other page it never connects, never loads Safe's SDK, and never shows up in a picker.
- In an iframe on another site, it asks once and gives up after `timeoutMs`.
- After a disconnect the app stays disconnected in that tab. It is not in the picker, so offer a button that calls `connect({ connector })` with the connector whose id is `safe`.
- A Safe stays on its own chain. Switching to another one fails, and the user stays connected.
- `sendTransaction` resolves with a Safe transaction hash. It is not on chain until enough owners have signed.

To connect a Safe to an app outside of Safe, use WalletConnect: `safe` from `@cropskit/walletconnect/catalog`.

## License

This package is MIT. The mark is Safe's; see `THIRD-PARTY-NOTICES.md`.

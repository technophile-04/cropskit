# @cropskit/walletconnect

Connects mobile wallets over WalletConnect, as a Pairing Transport for `@cropskit/core`. It draws no UI: show the pairing URI as a QR code or a deep link yourself.

```sh
pnpm add @cropskit/walletconnect @cropskit/core @walletconnect/universal-provider
```

## Set up

Create a project at https://dashboard.reown.com and add every origin of the app to its allowed domains, including `http://localhost:3000`.

```ts
import { walletConnectWallet } from "@cropskit/walletconnect";
import { createConfig, http } from "wagmi";
import { mainnet } from "wagmi/chains";

export const config = createConfig({
  chains: [mainnet],
  connectors: [walletConnectWallet({ projectId: "YOUR_PROJECT_ID" })],
  ssr: true,
  transports: { [mainnet.id]: http() },
});
```

- The connector's id is `walletConnect`. Do not add `walletConnect()` from `wagmi` next to it.
- `metadata` sets what wallets show. Its `url` must be the page's origin.
- Outside `wagmi`, use `walletConnectTransport({ projectId, chains })`.

## Open a wallet on the same phone

`/catalog` has the links of common wallets and never touches the network. Render a real link as soon as you have the URI: Safari refuses to open an app after an `await` in a click handler.

```tsx
import {
  buildDeepLinkHref,
  getInstallUrl,
  metaMask,
  rainbow,
} from "@cropskit/walletconnect/catalog";

type Props = { uri: string; platform: "ios" | "android"; onMissing: (installUrl?: string) => void };

export function MobileWallets({ uri, platform, onMissing }: Props) {
  return [rainbow, metaMask].map((wallet) => (
    <a
      key={wallet.id}
      href={buildDeepLinkHref(wallet, uri, platform)}
      onClick={() => {
        // Still here after two seconds: the app is not installed.
        setTimeout(() => {
          if (document.visibilityState === "visible") onMissing(getInstallUrl(wallet, platform));
        }, 2_000);
      }}
    >
      {wallet.name}
    </a>
  ));
}
```

Each entry has the wallet's official `icon` as a data URI. Import the wallets you show by name: all of them together are about 7 kB, and bundlers drop the rest.

Add any other wallet with `defineDeepLinkWallet({ id, name, link, icon })`, where `link` is what comes before `?uri=`.

Both functions return `undefined` when a wallet has nothing for that platform. Leave that wallet out.

## What it does and when

- It downloads and starts the SDK only when the user connects, or when this browser has a session to restore. Before that it makes no request and does not open `indexedDB`, so it is safe to render on a server.
- For a code that shows sooner, call `warmUp(connector)` from `@cropskit/core/pairing` when the user points at or focuses the wallet's button. It downloads and starts the SDK, and leaves the relay alone. `ConnectModal` in `@cropskit/ui` does this. Never call it on page load.
- Accounts and methods count per chain. What a wallet approved on Ethereum only is refused on Base with code 4200.
- Each `projectId` gets one client per page, also under React StrictMode and hot updates.
- Telemetry is off. While connecting it contacts two hosts, which see the page's origin, the `projectId` and the user's IP address: `relay.walletconnect.org`, and `verify.walletconnect.org`, which lets wallets warn about impostor websites.
- Signing goes to the wallet. Reads go to the `transports` or the `client` of the `wagmi` config, never to WalletConnect's RPC. A `client` needs `useWallet` or `restoreSession` on the page.
- With a Content Security Policy, allow `wss://relay.walletconnect.org` in `connect-src` and `https://verify.walletconnect.org` in `frame-src`.

## When it fails

Pass errors to `normalizeError` from `@cropskit/core` and show `message` and `remediation`. For WalletConnect that means:

- `E_PAIRING_DOMAIN_NOT_ALLOWED`: add the page's exact origin to the project's allowed domains at https://dashboard.reown.com, then reload.
- `E_PAIRING_PROJECT_INVALID`: copy the `projectId` again from https://dashboard.reown.com, and check that this build has it.
- `E_PAIRING_RELAY_UNREACHABLE`: check the network and ad blockers, and allow `wss://relay.walletconnect.org` in `connect-src`. If only one website fails, check its allowed domains.
- `E_PAIRING_EXPIRED`, `E_SESSION_EXPIRED`: connect again for a new code.
- `E_STORAGE_UNAVAILABLE`: the browser blocks `indexedDB`, for example in a private window.

## License

This package is MIT. `@walletconnect/universal-provider` `^2.21.8` is supported:

- Releases `2.21.9+` use the WalletConnect Community License, which requires Reown's network and carries usage limits; review its `LICENSE.md` before shipping.
- Teams wanting a pure Apache-2.0 dependency tree can pin the last Apache-2.0 release: `npm install --save-exact @walletconnect/universal-provider@2.21.8` (or `pnpm add --save-exact @walletconnect/universal-provider@2.21.8`).

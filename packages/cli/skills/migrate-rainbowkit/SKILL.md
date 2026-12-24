---
name: migrate-rainbowkit
description: Moves a React app from RainbowKit and wagmi v2 to cropskit and wagmi v3. Use when an app depends on @rainbow-me/rainbowkit, or when `cropskit doctor` reports D_LEFTOVER_PACKAGE or D_LEFTOVER_IMPORT.
---

# Migrate from RainbowKit to cropskit

## 1. List what the app uses

```sh
grep -rnE "@rainbow-me/rainbowkit|async-storage|indexedDB" --exclude-dir=node_modules --exclude-dir=.next --exclude='*-lock.*' --exclude='*.lock*' .
```

Done when every hit has a row in the table of step 4, or a note saying what replaces it.

## 2. Swap the packages

```sh
npm uninstall @rainbow-me/rainbowkit @react-native-async-storage/async-storage
npm install wagmi@^3 viem@^2 @tanstack/react-query@^5
npx @cropskit/cli add ui
npx @cropskit/cli add walletconnect  # only if the app offered phone wallets
```

Use the app's own package manager. Remove the `indexedDB` stubs, webpack aliases and `transpilePackages` entries that were there for RainbowKit.

wagmi v3 renamed or removed these:

- `useAccount` → `useConnection`, `useAccountEffect` → `useConnectionEffect`, `useSwitchAccount` → `useSwitchConnection`. The old names still work, and are deprecated.
- `useConnect().connectors` → `useConnectors()`, `useSwitchChain().chains` → `useChains()`, `useDisconnect().connectors` → `useConnections()`.
- Connectors from `wagmi/connectors` need their SDK installed by the app. `injected()` needs none.

## 3. Replace the config and the providers

```diff
-import { darkTheme, getDefaultConfig, RainbowKitProvider } from "@rainbow-me/rainbowkit";
-import "@rainbow-me/rainbowkit/styles.css";
+import { walletConnectWallet } from "@cropskit/walletconnect";
+import { createConfig, http, injected } from "wagmi";

-export const config = getDefaultConfig({
-  appName: "My app",
-  projectId,
-  chains: [mainnet],
-  ssr: true,
-});
+export const config = createConfig({
+  chains: [mainnet],
+  connectors: [injected(), walletConnectWallet({ projectId })],
+  ssr: true,
+  transports: { [mainnet.id]: http() },
+});

-<WagmiProvider config={config}>
+<WagmiProvider config={config} reconnectOnMount={false}>
   <QueryClientProvider client={queryClient}>
-    <RainbowKitProvider theme={darkTheme()}>{children}</RainbowKitProvider>
+    {children}
   </QueryClientProvider>
 </WagmiProvider>
```

- There is no provider of our own. On pages without a connect button or `useWallet`, render `<CropsKitSession />` from `@cropskit/react` once, or the session is not restored there.
- `connectorsForWallets` and wallet lists go away: installed wallets announce themselves. For links to phone wallets, pass `mobileWallets` to `ConnectButton`, with entries from `@cropskit/walletconnect/catalog`.
- Users connect once more after the upgrade, because connector ids differ.

## 4. Replace the components

| RainbowKit                         | cropskit                                                                             |
| ---------------------------------- | ------------------------------------------------------------------------------------ |
| `<ConnectButton />`                | `<ConnectButton />` from `@cropskit/ui`, and `import "@cropskit/ui/styles.css"` once |
| `<ConnectButton showBalance />`    | the same prop; the balance is in the account popover, and off by default             |
| `<ConnectButton.Custom>`           | `<ConnectModal>` and `<AccountPopover>` around your own button, as below             |
| `useConnectModal()`                | `<ConnectModal>` around the button that called `openConnectModal`                    |
| `useAccountModal()`                | `<AccountPopover>` around the button that called `openAccountModal`                  |
| `useChainModal()`                  | `<NetworkSwitcher />`                                                                |
| `darkTheme()`, `lightTheme()`      | nothing: colors follow the system, or a `dark` or `light` class on an ancestor       |
| `theme.colors.accentColor`         | `--cropskit-primary` and `--cropskit-primary-foreground`                             |
| `theme.radii`                      | `--cropskit-radius`                                                                  |
| `RainbowKitAuthenticationProvider` | `useSiwe` from `@cropskit/react/siwe` with a `SiweAdapter`                           |

```tsx
import { useWallet } from "@cropskit/react";
import { AccountPopover, ConnectModal } from "@cropskit/ui";

export function WalletButton() {
  const wallet = useWallet();
  if (wallet.status === "loading") return <button disabled>…</button>;
  if (wallet.status === "disconnected")
    return (
      <ConnectModal>
        <button>Connect</button>
      </ConnectModal>
    );
  return (
    <AccountPopover>
      <button>{wallet.address}</button>
    </AccountPopover>
  );
}
```

## 5. Prove it

Done when all of these hold:

- `npx @cropskit/cli doctor --json` prints `"ok": true` and an empty `findings`.
- The `grep` of step 1 finds nothing.
- The app typechecks and builds.
- In a browser, connecting, reloading and disconnecting work. `devWallet()` from `@cropskit/dev` does this without an extension.

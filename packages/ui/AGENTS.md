# @cropskit/ui

Wallet UI for React 19, `wagmi` v3 and Base UI. Set up the `wagmi` config and providers as `@cropskit/react` describes.

```sh
pnpm add @cropskit/ui @cropskit/core @cropskit/react
```

```tsx
import "@cropskit/ui/styles.css";
import { ConnectButton, NetworkSwitcher } from "@cropskit/ui";
import { mainnet } from "wagmi/chains";

export function Header() {
  return <ConnectButton resolveEns showBalance />;
}

export function SendForm() {
  return (
    <form>
      <NetworkSwitcher chainId={mainnet.id} />
      <input name="amount" />
    </form>
  );
}
```

## Components

- `<ConnectButton />`: connects, then shows the account.
- `<ConnectModal>` and `<AccountPopover>`: the same surfaces, opened by the button you pass as `children`. The popover renders nothing while disconnected.
- `<ConnectPanel />` and `<AccountPanel />`: the same views in the page, for a login or settings route. No backdrop, and the focus stays where it is. The first renders nothing while a wallet is connected, the second nothing while none is. With both on one page, `const dialog = useConnectDialog()` and `<ConnectPanel dialog={dialog} />{!dialog.isOpen && <AccountPanel />}` keeps the account back while the first says that it worked.
- `<NetworkSwitcher chainId />`: a notice while the wallet is on another network than `chainId`. Without `chainId`, a list of the config's networks. Put it next to a form, never in its place.
- `<Blockie address />`: the usual picture of an address. Size it from outside.
- `<SiweVerifyStep adapter />` from `@cropskit/ui/siwe`: asks a connected user to sign in. Put it once next to the connect button. It opens by itself until the user signs in or closes it, and again when your app calls `signIn` of `useSiwe` with the same adapter.

Props, all optional:

- `mobileWallets`: apps to open from a phone, such as `rainbow` from `@cropskit/walletconnect/catalog`. Needs a connector that pairs, such as `walletConnectWallet`.
- `ensName`, `ensAvatar`: identity you already verified. `resolveEns` looks it up through the config's Ethereum transport, and shows a name only if it points back at the address.
- `showBalance`: reads the balance while the account is open.
- `accountActions`: your own buttons and links in the account. It stays open when they are pressed. To close it, pass a function: `accountActions={(close) => <button type="button" onClick={close}>…</button>}`.
- `portalContainer`: where to mount the dialog or popover, `<body>` by default. The panels have none.
- `onClose`, only on the panels: adds a close button. `className` goes on their root.
- `dialog`, only on `<ConnectPanel />`: what `useConnectDialog` returned, to read or drive the view yourself. Then `mobileWallets` goes to the hook, and the types refuse it here. Either way, a panel contacts no relay for the links before the user presses `show-links`.

`resolveEns` and `showBalance` are off by default, because they make requests. A chain with an `iconUrl` shows that as its logo. The networks most apps start with have their official one built in, gray for a testnet, and any other shows its initial.

Pointing at or focusing `pairing-option` in the open dialog lets its connector get ready, so that the code shows at once. `@cropskit/walletconnect` then downloads its SDK and starts it. Before the user opens the dialog, nothing does.

## Theme

These three change most: `--cropskit-primary`, `--cropskit-primary-foreground`, `--cropskit-radius`. The others are `--cropskit-` plus `cut`, `background`, `foreground`, `popover`, `popover-foreground`, `muted`, `muted-foreground`, `border`, `ring`, `destructive`, `warning`, `success`, `backdrop`, `shadow`, `font-sans`, `font-mono`, `ease-out`, `ease-in-out`, `ease-drawer`.

- Unset ones fall back to shadcn's (`--primary`, `--radius`, …), then to our defaults. Values are whole CSS colors.
- Every corner follows `--cropskit-radius`, 8px by default. At 0px, corners are square and the main button of each view has one cut off, `--cropskit-cut` in size.
- To theme one part of a page, set them on an ancestor and pass an element inside it as `portalContainer`.
- Colors follow the system. `dark` or `light` as a class or `data-theme` on an ancestor decides instead, so an app with only a light theme needs `<html class="light">`.
- Dialogs, popovers and backdrops share `--cropskit-z-index`, 2147483000 by default, so that they cover sticky headers. Lower it on `:root` if something of yours has to stay on top.
- All rules are in `@layer cropskit` with zero specificity, so any unlayered rule wins. With Tailwind v4, declare the order first, or its reset wins: `@layer theme, base, cropskit, components, utilities;`

## DOM contract

Select these in tests and CSS. Anything else may change.

- `data-cropskit`: on the root of each component and surface.
- `data-slot`: the part. Surfaces: `connect-button`, `connect-modal`, `connect-panel`, `siwe-modal`, `account-popover`, `account-panel`, `network-switcher`. Layout: `header`, `title`, `view`, `label`, `notice`, `exits`, `account-actions`. Actions: `wallet-option`, `pairing-option`, `mobile-link`, `show-links`, `network-button`, `switch`, `refresh`, `retry`, `sign-in`, `back`, `close`, `disconnect`. Pictures: `wallet-icon`, `avatar`, `portrait`, `pairing-qr`, `progress`.
- `data-primary`: on the main button of a view.
- `data-state`: `loading`, `disconnected`, `connected` or `unsupported-chain` on the button; `idle`, `pending` or `failed` on the dialogs, connect panel and switcher. The connect dialog and panel are also `connected` for a moment, before they close by themselves.
- `data-view`: what a dialog, popover or panel shows. `data-error-code`: why it failed, an `E_*` code.
- `data-network-status`: `supported` or `unsupported`; on the switcher also `switching` or `failed`.
- `data-address`: the whole address, on the button while a wallet is connected.
- `data-group` on groups of wallets, and `data-availability` on wallets.

To open a dialog of your own after `<ConnectModal />`, wait until that has closed: Base UI gives focus back on close, and would take it from yours.

It works under `style-src 'self'`. Blocks to copy and edit instead are in the project's shadcn registry; they use the same hooks and slots, but not `data-cropskit`, so this stylesheet leaves them alone.

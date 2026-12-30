# @cropskit/react

React 19 hooks over `wagmi` v3 and `@cropskit/core`. No provider, DOM nodes, styles or store of its own.

## Set up

Both `ssr: true` and `reconnectOnMount={false}` are required, also in apps without a server. Without the first, `wagmi` drops the connected wallet whenever `WagmiProvider` renders again. Without the second, it reopens every wallet that ever approved the site.

```tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { cookieStorage, createConfig, createStorage, http, injected, WagmiProvider } from "wagmi";
import type { Config, State } from "wagmi";
import { mainnet } from "wagmi/chains";

// Keep this in a file without "use client", so that the server can call it too.
export function createAppConfig(): Config {
  return createConfig({
    chains: [mainnet],
    connectors: [injected()],
    ssr: true,
    storage: createStorage({ storage: cookieStorage }),
    transports: { [mainnet.id]: http() },
  });
}

export function Providers(props: { children: ReactNode; initialState?: State | undefined }) {
  const [config] = useState(createAppConfig);
  const [queryClient] = useState(() => new QueryClient());
  return (
    <WagmiProvider config={config} initialState={props.initialState} reconnectOnMount={false}>
      <QueryClientProvider client={queryClient}>{props.children}</QueryClientProvider>
    </WagmiProvider>
  );
}
```

- **With a server:** create a config for each request, and pass `cookieToInitialState(createAppConfig(), cookieHeader)` as `initialState`.
- **Static export or SPA:** leave out `storage` and `initialState`.

## Hooks

- `useWallet()`: the `WalletState` of `@cropskit/core`. It is `loading` on the server, during hydration, and until the last session is restored, which it starts itself. Render a placeholder for `loading`, not a Connect button.
- `useWallets()`: picker rows, as `{ connector, meta, isRecent }`. An empty list means this browser has no way to connect.
- `useConnectFlow({ delayedMs, timeoutMs, onError })`: `attempt`, `connect(connector)`, `cancel()`, `retry()` and `reset()`. A pending attempt has `delayed` and maybe a pairing `uri`; a failed one has a `CropsKitError`. Each call tracks its own attempt, so call it once per picker.
- `useConnectDialog({ mobileWallets, onError })`: everything a connect dialog does, for drawing your own. Render `view` by its `name`, and pass clicks to `choose`, which also opens a closed dialog, `follow`, `retry` and `back`. The last view, `connected`, closes by itself after 750 ms. A native `<dialog>` needs `if (dialog.isOpen) dialog.setOpen(false)` in its `onClose`, because `isOpen` is `false` while a wallet shows its own window. If `linksStatus` is `idle` and `links.length > 0`, show an "Open a wallet app" button that calls `prepareLinks()`, which contacts the relay. Open a picker that is part of the page with `browse()`, not `setOpen(true)`, so that its links stay `idle` on a phone too. It has `useConnectFlow` inside, so do not call both.
- `useDisconnectWallet()`: a function that ends every connection. It never rejects; see `failures`.
- `useNetworkSwitch({ timeoutMs, onError })`: `state`, `current`, `chains`, `switchTo(chainId)` and `cancel()`. `switchTo` never rejects: it resolves `true` once the wallet is on that chain, and `false` if the switch failed, was cancelled or was not needed. While pending it ignores other calls. Call the hook once per switcher.
- `<CropsKitSession />`: restores the session and renders nothing. Only for pages that never call `useWallet`.

`onError` gets the `CropsKitError` of each failure once, and nothing of what is cancelled.

```tsx
import { useConnectFlow, useDisconnectWallet, useWallet, useWallets } from "@cropskit/react";

export function Wallet() {
  const wallet = useWallet();
  const wallets = useWallets();
  const { attempt, connect, cancel } = useConnectFlow();
  const disconnect = useDisconnectWallet();

  if (wallet.status === "loading") return <p>…</p>;
  if (wallet.status !== "disconnected")
    return <button onClick={() => void disconnect()}>{wallet.address}</button>;
  if (attempt.status === "pending") return <button onClick={cancel}>Cancel</button>;
  return (
    <>
      {attempt.status === "failed" && <p>{attempt.error.message}</p>}
      {wallets.map(({ connector }) => (
        <button key={connector.uid} onClick={() => connect(connector)}>
          {connector.name}
        </button>
      ))}
    </>
  );
}
```

## Opt-in hooks

From `@cropskit/react/capabilities`:

- `useCapabilities({ chainId })`: `atomic`, `hasPaymaster` and the raw `capabilities` once `ready`.
- `useAtomicCalls({ timeoutMs })`: `batch`, `send({ calls })` and `reset()`. It gives up after 5 minutes unless told otherwise. A `sent` batch has the `id` for `wagmi`'s `useWaitForCallsStatus`.
- `useDelegation({ chainId })`: whether the account runs a contract's code through EIP-7702.

`useSiwe(adapter)` from `@cropskit/react/siwe` signs the user in with your server. Components that pass the same adapter share one session, so create it outside of them.

```tsx
import type { SiweAdapter } from "@cropskit/core/siwe";
import { useSiwe } from "@cropskit/react/siwe";

const post = (path: string, body: unknown, signal: AbortSignal) =>
  fetch(path, { method: "POST", body: JSON.stringify(body), signal });

const adapter: SiweAdapter = {
  getNonce: async ({ signal }) => (await fetch("/api/nonce", { signal })).text(),
  verify: async ({ message, signature, signal }) =>
    (await post("/api/verify", { message, signature }, signal)).ok,
  signOut: () => fetch("/api/sign-out", { method: "POST" }),
};

export function SignIn() {
  const { session, signIn, cancel, signOut } = useSiwe(adapter);
  if (session.status === "signed-in") return <button onClick={signOut}>Sign out</button>;
  if (session.status === "signing") return <button onClick={cancel}>Cancel</button>;
  return (
    <>
      {session.status === "failed" && <p>{session.error.message}</p>}
      <button onClick={() => signIn()}>Sign in</button>
    </>
  );
}
```

- Add `getSession`, or a reload signs the user out in the UI.
- Changing account or disconnecting ends the session. Changing chain only ends an attempt.
- `signIn({ connector })` connects first, with a single prompt if the wallet can do both (ERC-7846).

## Vendor SDKs that only offer hooks

`createSessionHandle<T>()` carries a hook's result to a connector. Call `handle.set(value)` in an effect below the vendor's provider, and `await handle.until(matches, { signal })` in the connector. Import it from `@cropskit/react/config` in files that the server loads.

To write an adapter for such a vendor, use `createHookSession` from `@cropskit/react/session`. It turns what the hooks return into the `WalletSession` that `sessionConnector` in `@cropskit/core/session` takes.

```tsx
import { sessionConnector, type WalletSession } from "@cropskit/core/session";
import { createHookSession } from "@cropskit/react/session";
import { type ReactNode, useEffect } from "react";

type Provider = Awaited<ReturnType<WalletSession["login"]>>;
type VendorWallet = { address: string; provider: Provider };
declare function useVendor(): {
  isLoaded: boolean;
  wallet: VendorWallet | null;
  openLogin: () => void;
  logOut: () => Promise<void>;
};

const session = createHookSession<VendorWallet>({
  id: "vendor",
  keyOf: ({ address }) => address,
  toProvider: (wallet) => wallet().provider,
});
export const vendor = sessionConnector({ id: "vendor", name: "Vendor", session });

export function VendorBridge({ children }: { children: ReactNode }): ReactNode {
  const { isLoaded, wallet, openLogin, logOut } = useVendor();
  useEffect(() => {
    session.set({ wallet: isLoaded ? wallet : undefined, login: openLogin, logout: logOut });
  }, [isLoaded, wallet, openLogin, logOut]);
  return children;
}
```

- `wallet` is `undefined` until the vendor knows whether there is a user, then a wallet or `null`.
- Call `session.refuse()` when the vendor says that its window was closed, or `session.refuse(error)` when its login failed.

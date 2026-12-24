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
- `useConnectFlow({ delayedMs, timeoutMs })`: `attempt`, `connect(connector)`, `cancel()`, `retry()` and `reset()`. A pending attempt has `delayed` and maybe a pairing `uri`; a failed one has a `CropsKitError`. Each call tracks its own attempt, so call it once per picker.
- `useConnectDialog({ mobileWallets })`: everything a connect dialog does, for drawing your own. Render `view` by its `name`, and pass clicks to `choose`, `follow`, `retry` and `back`. The last view is `connected`, whose `from` is the one before it; it closes by itself after 400 ms. It has `useConnectFlow` inside, so do not call both.
- `useDisconnectWallet()`: a function that ends every connection. It never rejects; see `failures`.
- `<CropsKitSession />`: restores the session and renders nothing. Only for pages that never call `useWallet`.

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

## Vendor SDKs that only offer hooks

`createSessionHandle<T>()` carries a hook's result to a connector. Call `handle.set(value)` in an effect below the vendor's provider, and `await handle.until(matches, { signal })` in the connector. Import it from `@cropskit/react/config` in files that the server loads.

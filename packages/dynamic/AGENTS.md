# @cropskit/dynamic

Makes a user's Dynamic login a `wagmi` wallet, next to any other connector. It does not use `@dynamic-labs/wagmi-connector`, which takes over the config.

```sh
pnpm add @cropskit/dynamic @cropskit/core @cropskit/react @dynamic-labs/sdk-react-core @dynamic-labs/ethereum
```

## Set up

Call `dynamicAdapter()` once, outside of any component. Add its `connector` to the config, and render its `Provider` inside `DynamicContextProvider`.

```tsx
"use client";

import { dynamicAdapter } from "@cropskit/dynamic";
import { CropsKitSession } from "@cropskit/react";
import { DynamicContextProvider } from "@dynamic-labs/sdk-react-core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createConfig, http, WagmiProvider } from "wagmi";
import { base, mainnet } from "wagmi/chains";

const dynamic = dynamicAdapter();
const queryClient = new QueryClient();
const config = createConfig({
  chains: [mainnet, base],
  connectors: [dynamic.connector],
  ssr: true,
  transports: { [mainnet.id]: http(), [base.id]: http() },
});

export function Providers({ children }: { children: ReactNode }) {
  return (
    <DynamicContextProvider settings={{ environmentId: "YOUR_ENVIRONMENT_ID" }}>
      <WagmiProvider config={config} reconnectOnMount={false}>
        <QueryClientProvider client={queryClient}>
          <dynamic.Provider>
            <CropsKitSession />
            {children}
          </dynamic.Provider>
        </QueryClientProvider>
      </WagmiProvider>
    </DynamicContextProvider>
  );
}
```

- Add `walletConnectors: [EthereumWalletConnectors]` from `@dynamic-labs/ethereum` to `settings`, and enable embedded wallets for Ethereum in the Dynamic dashboard. Without a wallet, connecting fails with an error that says so.
- Enable every chain of the `wagmi` config in the dashboard as well.
- The connector's id is `dynamic`. Options are `name` and `icon`, for example to call it "Email or social".
- The adapter runs in the browser only. If a server component needs a config for `cookieToInitialState`, give it one with the same `storage` and without this adapter.

## What it does

- Connecting opens Dynamic's window, unless the user is logged in already. Closing it is `E_USER_REJECTED`.
- Disconnecting logs the user out of Dynamic too.
- A login, logout, or change of account or chain through Dynamic's own UI reaches `wagmi`.
- Switching to a chain that is not enabled in the dashboard fails, and the user stays connected.

## License

This package is MIT. The mark is Dynamic's; see `THIRD-PARTY-NOTICES.md`.

# @cropskit/privy

Makes a user's Privy login a `wagmi` wallet, next to any other connector. It does not use `@privy-io/wagmi`, which replaces the connectors of your config.

```sh
pnpm add @cropskit/privy @cropskit/core @cropskit/react @privy-io/react-auth
```

## Set up

Call `privyAdapter()` once, outside of any component. Add its `connector` to the config, and render its `Provider` inside `PrivyProvider`.

```tsx
"use client";

import { privyAdapter } from "@cropskit/privy";
import { CropsKitSession } from "@cropskit/react";
import { PrivyProvider } from "@privy-io/react-auth";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createConfig, http, WagmiProvider } from "wagmi";
import { base, mainnet } from "wagmi/chains";

const privy = privyAdapter();
const queryClient = new QueryClient();
const config = createConfig({
  chains: [mainnet, base],
  connectors: [privy.connector],
  ssr: true,
  transports: { [mainnet.id]: http(), [base.id]: http() },
});

export function Providers({ children }: { children: ReactNode }) {
  return (
    <PrivyProvider
      appId="YOUR_PRIVY_APP_ID"
      config={{ embeddedWallets: { ethereum: { createOnLogin: "users-without-wallets" } } }}
    >
      <WagmiProvider config={config} reconnectOnMount={false}>
        <QueryClientProvider client={queryClient}>
          <privy.Provider>
            <CropsKitSession />
            {children}
          </privy.Provider>
        </QueryClientProvider>
      </WagmiProvider>
    </PrivyProvider>
  );
}
```

- Set `createOnLogin`. A user who logs in by email has no wallet without it, and connecting fails with an error that says so.
- If you set Privy's `supportedChains`, include every chain of the `wagmi` config.
- The connector's id is `privy`. Options are `name` and `icon`, for example to call it "Email or social".
- The adapter runs in the browser only. If a server component needs a config for `cookieToInitialState`, give it one with the same `storage` and no Privy.

## What it does

- Connecting opens Privy's window, unless the user is logged in already. Closing it is `E_USER_REJECTED`.
- Disconnecting logs the user out of Privy too.
- A login, logout or change of chain through Privy's own hooks reaches `wagmi`.
- A page that starts with a Privy user but without a `wagmi` session stays disconnected until the user connects, which then needs no window.
- It uses the first wallet that is linked to the user, and never a browser wallet that Privy merely found. When the user opens a wallet that is not linked, connecting fails with an error that says so.

## License

This package is MIT. The icon is a neutral one, because Privy's mark has no open license.

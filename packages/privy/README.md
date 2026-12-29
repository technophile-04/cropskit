# @cropskit/privy

Privy adapter for cropskit.

It turns a user's Privy login into a Session Connector, a standard `wagmi` connector that works next to browser and mobile Wallets. Disconnecting also logs the user out of Privy.

## Install

In an app that already uses `wagmi` v3 and `viem` v2:

```sh
npm install @cropskit/privy @cropskit/core @cropskit/react @privy-io/react-auth
```

## Usage

```tsx
"use client";

import { privyAdapter } from "@cropskit/privy";
import { CropsKitSession } from "@cropskit/react";
import { PrivyProvider } from "@privy-io/react-auth";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createConfig, http, WagmiProvider } from "wagmi";
import { mainnet } from "wagmi/chains";

const privy = privyAdapter();
const queryClient = new QueryClient();
const config = createConfig({
  chains: [mainnet],
  connectors: [privy.connector],
  ssr: true,
  transports: { [mainnet.id]: http() },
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

Without `createOnLogin`, a user who logs in by email has no Wallet, and connecting fails with an error that says so.

## Documentation

- [`@cropskit/privy` reference](https://cropskit.vercel.app/docs/reference/privy)
- [AGENTS.md](https://github.com/technophile-04/cropskit/blob/main/packages/privy/AGENTS.md), the guide for coding agents, which the package also ships for its own version

## License

[MIT](https://github.com/technophile-04/cropskit/blob/main/packages/privy/LICENSE).

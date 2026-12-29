# @cropskit/dynamic

Dynamic adapter for cropskit.

It turns a user's Dynamic login into a Session Connector, a standard `wagmi` connector that works next to browser and mobile Wallets. Disconnecting also logs the user out of Dynamic.

## Install

In an app that already uses `wagmi` v3 and `viem` v2:

```sh
npm install @cropskit/dynamic @cropskit/core @cropskit/react @dynamic-labs/sdk-react-core @dynamic-labs/ethereum
```

## Usage

```tsx
"use client";

import { dynamicAdapter } from "@cropskit/dynamic";
import { CropsKitSession } from "@cropskit/react";
import { DynamicContextProvider } from "@dynamic-labs/sdk-react-core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createConfig, http, WagmiProvider } from "wagmi";
import { mainnet } from "wagmi/chains";

const dynamic = dynamicAdapter();
const queryClient = new QueryClient();
const config = createConfig({
  chains: [mainnet],
  connectors: [dynamic.connector],
  ssr: true,
  transports: { [mainnet.id]: http() },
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

Add `walletConnectors: [EthereumWalletConnectors]` from `@dynamic-labs/ethereum` to `settings`, and enable embedded wallets for Ethereum in the Dynamic dashboard.

## Documentation

- [`@cropskit/dynamic` reference](https://cropskit.vercel.app/docs/reference/dynamic)
- [AGENTS.md](https://github.com/technophile-04/cropskit/blob/main/packages/dynamic/AGENTS.md), the guide for coding agents, which the package also ships for its own version

## License

[MIT](https://github.com/technophile-04/cropskit/blob/main/packages/dynamic/LICENSE). Third-party artwork is credited in [THIRD-PARTY-NOTICES.md](https://github.com/technophile-04/cropskit/blob/main/packages/dynamic/THIRD-PARTY-NOTICES.md).

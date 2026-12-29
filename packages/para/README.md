# @cropskit/para

Para adapter for cropskit.

It turns a user's Para login into a Session Connector, a standard `wagmi` connector that works next to browser and mobile Wallets. Disconnecting also logs the user out of Para.

## Install

In an app that already uses `wagmi` v3 and `viem` v2:

```sh
npm install @cropskit/para @cropskit/core @cropskit/react @getpara/react-sdk
```

## Usage

```tsx
"use client";

import { paraAdapter } from "@cropskit/para";
import { CropsKitSession } from "@cropskit/react";
import { Environment, ParaProvider } from "@getpara/react-sdk";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createConfig, http, WagmiProvider } from "wagmi";
import { mainnet } from "wagmi/chains";

const para = paraAdapter();
const queryClient = new QueryClient();
const config = createConfig({
  chains: [mainnet],
  connectors: [para.connector],
  ssr: true,
  transports: { [mainnet.id]: http() },
});

export function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <ParaProvider
        paraClientConfig={{ apiKey: "YOUR_API_KEY", env: Environment.BETA }}
        config={{ appName: "My app" }}
      >
        <WagmiProvider config={config} reconnectOnMount={false}>
          <para.Provider>
            <CropsKitSession />
            {children}
          </para.Provider>
        </WagmiProvider>
      </ParaProvider>
    </QueryClientProvider>
  );
}
```

Import `@getpara/react-sdk/styles.css` once, and turn on EVM wallets for the API key in the Para developer portal.

## Documentation

- [`@cropskit/para` reference](https://cropskit.vercel.app/docs/reference/para)
- [AGENTS.md](https://github.com/technophile-04/cropskit/blob/main/packages/para/AGENTS.md), the guide for coding agents, which the package also ships for its own version

## License

[MIT](https://github.com/technophile-04/cropskit/blob/main/packages/para/LICENSE).

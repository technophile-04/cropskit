# @cropskit/thirdweb

thirdweb adapter for cropskit.

It turns a user's thirdweb login into a Session Connector, a standard `wagmi` connector that works next to browser and mobile Wallets. Disconnecting also logs the user out of thirdweb.

## Install

In an app that already uses `wagmi` v3 and `viem` v2:

```sh
npm install @cropskit/thirdweb @cropskit/core @cropskit/react thirdweb
```

## Usage

```tsx
"use client";

import { thirdwebAdapter } from "@cropskit/thirdweb";
import { CropsKitSession } from "@cropskit/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createThirdwebClient } from "thirdweb";
import { ThirdwebProvider } from "thirdweb/react";
import { createConfig, http, WagmiProvider } from "wagmi";
import { mainnet } from "wagmi/chains";

const thirdweb = thirdwebAdapter({
  client: createThirdwebClient({ clientId: "YOUR_CLIENT_ID" }),
});
const queryClient = new QueryClient();
const config = createConfig({
  chains: [mainnet],
  connectors: [thirdweb.connector],
  ssr: true,
  transports: { [mainnet.id]: http() },
});

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThirdwebProvider>
      <WagmiProvider config={config} reconnectOnMount={false}>
        <QueryClientProvider client={queryClient}>
          <thirdweb.Provider>
            <CropsKitSession />
            {children}
          </thirdweb.Provider>
        </QueryClientProvider>
      </WagmiProvider>
    </ThirdwebProvider>
  );
}
```

thirdweb's SDK reports each connection to `c.thirdweb.com` and has no option to turn that off. The bundled [guide](https://github.com/technophile-04/cropskit/blob/main/packages/thirdweb/AGENTS.md) lists what it sends and how to block it.

## Documentation

- [`@cropskit/thirdweb` reference](https://cropskit.vercel.app/docs/reference/thirdweb)
- [AGENTS.md](https://github.com/technophile-04/cropskit/blob/main/packages/thirdweb/AGENTS.md), the guide for coding agents, which the package also ships for its own version

## License

[MIT](https://github.com/technophile-04/cropskit/blob/main/packages/thirdweb/LICENSE). Third-party artwork is credited in [THIRD-PARTY-NOTICES.md](https://github.com/technophile-04/cropskit/blob/main/packages/thirdweb/THIRD-PARTY-NOTICES.md).

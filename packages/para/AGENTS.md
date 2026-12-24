# @cropskit/para

Makes a user's Para wallet a `wagmi` wallet, next to any other connector. It does not use `@getpara/react-sdk/wagmi`, which creates a config of its own.

```sh
pnpm add @cropskit/para @cropskit/core @cropskit/react @getpara/react-sdk
```

## Set up

Call `paraAdapter()` once, outside of any component. Add its `connector` to the config, and render its `Provider` inside `ParaProvider`, which needs the `QueryClientProvider` around it.

```tsx
"use client";

import { paraAdapter } from "@cropskit/para";
import { CropsKitSession } from "@cropskit/react";
import { Environment, ParaProvider } from "@getpara/react-sdk";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createConfig, http, WagmiProvider } from "wagmi";
import { base, mainnet } from "wagmi/chains";

const para = paraAdapter();
const queryClient = new QueryClient();
const config = createConfig({
  chains: [mainnet, base],
  connectors: [para.connector],
  ssr: true,
  transports: { [mainnet.id]: http(), [base.id]: http() },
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

- Import `@getpara/react-sdk/styles.css` once, for Para's window.
- Turn on EVM wallets for the API key in the Para developer portal. Without one, connecting fails with an error that says so.
- Leave out `externalWalletConfig`. The adapter uses embedded wallets only, because the picker lists browser wallets itself.
- The connector's id is `para`. Options are `name` and `icon`, for example to call it "Email or social".
- The adapter runs in the browser only. If a server component needs a config for `cookieToInitialState`, give it one with the same `storage` and without this adapter.

## What it does

- Connecting opens Para's window, unless the user is logged in already. Closing it is `E_USER_REJECTED`.
- Disconnecting logs the user out of Para too.
- A login, logout or change of wallet through Para's own hooks reaches `wagmi`.
- It signs in the browser, and sends transactions through the `transports` of the `wagmi` config.

## License

This package is MIT. The icon is a neutral one, because Para's mark has no open license.

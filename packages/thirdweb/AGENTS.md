# @cropskit/thirdweb

Makes a user's thirdweb wallet a `wagmi` wallet, next to any other connector.

```sh
pnpm add @cropskit/thirdweb @cropskit/core @cropskit/react thirdweb
```

## Set up

Call `thirdwebAdapter()` once, outside of any component. Add its `connector` to the config, and render its `Provider` inside `ThirdwebProvider`.

```tsx
"use client";

import { thirdwebAdapter } from "@cropskit/thirdweb";
import { CropsKitSession } from "@cropskit/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createThirdwebClient } from "thirdweb";
import { ThirdwebProvider } from "thirdweb/react";
import { createConfig, http, WagmiProvider } from "wagmi";
import { base, mainnet } from "wagmi/chains";

const thirdweb = thirdwebAdapter({
  client: createThirdwebClient({ clientId: "YOUR_CLIENT_ID" }),
});
const queryClient = new QueryClient();
const config = createConfig({
  chains: [mainnet, base],
  connectors: [thirdweb.connector],
  ssr: true,
  transports: { [mainnet.id]: http(), [base.id]: http() },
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

- `connect` takes what `useConnectModal` takes besides `client`, such as `wallets` and `accountAbstraction`. Use it to offer only logins such as `inAppWallet()`, because the picker lists browser wallets itself.
- The connector's id is `thirdweb`. Other options are `name` and `icon`.
- Do not render thirdweb's `<AutoConnect>` yourself. The `Provider` does, with the same options.
- The adapter runs in the browser only. If a server component needs a config for `cookieToInitialState`, give it one with the same `storage` and without this adapter.

## What it does

- Connecting opens thirdweb's window, unless a wallet is active already. Closing it is `E_USER_REJECTED`.
- Disconnecting logs the user out of thirdweb too, and rejects when thirdweb could not do it.
- It wakes thirdweb on page load only when thirdweb is the wallet the user connected last, or when a login that redirected comes back. Other visitors cause no request.
- thirdweb's own SDK reports every connection, a restored one included, to `c.thirdweb.com`: the wallet's address, its type, the chain and your client id. It has no option to turn that off. Say so in your privacy policy, and allow the host in `connect-src` or block it there. Connecting works either way.
- Methods that thirdweb's wallets lack, such as `eth_sign`, are refused with code 4200 and never reach an RPC node.
- A wallet that connects, changes or disconnects through thirdweb's own UI reaches `wagmi`.

## License

This package is MIT. The mark is thirdweb's; see `THIRD-PARTY-NOTICES.md`.

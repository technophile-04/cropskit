# @cropskit/ui

Accessible, themeable wallet UI for wagmi apps, built on the public cropskit hooks.

The components are built on Base UI and inherit shadcn/ui tokens. All rules sit in `@layer cropskit`, so your own unlayered CSS wins.

## Install

```sh
npm install @cropskit/ui @cropskit/react @cropskit/core wagmi viem @tanstack/react-query
```

## Usage

```tsx
import "@cropskit/ui/styles.css";
import { ConnectButton } from "@cropskit/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createConfig, http, injected, WagmiProvider } from "wagmi";
import { mainnet } from "wagmi/chains";

const config = createConfig({
  chains: [mainnet],
  connectors: [injected()],
  ssr: true,
  transports: { [mainnet.id]: http() },
});
const queryClient = new QueryClient();

export function App() {
  return (
    <WagmiProvider config={config} reconnectOnMount={false}>
      <QueryClientProvider client={queryClient}>
        <ConnectButton />
      </QueryClientProvider>
    </WagmiProvider>
  );
}
```

To own the markup instead, copy the components into a shadcn project with `npx @cropskit/cli add ui`.

## Documentation

- [`@cropskit/ui` reference](https://cropskit.vercel.app/docs/reference/ui)
- [AGENTS.md](https://github.com/technophile-04/cropskit/blob/main/packages/ui/AGENTS.md), the guide for coding agents, which the package also ships for its own version

## License

[MIT](https://github.com/technophile-04/cropskit/blob/main/packages/ui/LICENSE). Third-party artwork is credited in [THIRD-PARTY-NOTICES.md](https://github.com/technophile-04/cropskit/blob/main/packages/ui/THIRD-PARTY-NOTICES.md).

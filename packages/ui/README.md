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
- [AGENTS.md](AGENTS.md), a guide for coding agents that matches the installed version

## License

[MIT](LICENSE). Third-party artwork is credited in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

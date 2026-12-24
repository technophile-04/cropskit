import "@cropskit/ui/styles.css";
import { ConnectButton } from "@cropskit/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createConfig, http, injected, WagmiProvider } from "wagmi";
import { mainnet } from "wagmi/chains";

const queryClient = new QueryClient();
const config = createConfig({
  chains: [mainnet],
  connectors: [injected()],
  ssr: true,
  transports: { [mainnet.id]: http() },
});

export function App() {
  return (
    <WagmiProvider config={config} reconnectOnMount={false}>
      <QueryClientProvider client={queryClient}>
        <ConnectButton />
      </QueryClientProvider>
    </WagmiProvider>
  );
}

import { WagmiAdapter } from "@reown/appkit-adapter-wagmi";
import { mainnet } from "@reown/appkit/networks";
import { createAppKit } from "@reown/appkit/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider } from "wagmi";

const projectId = "00000000000000000000000000000000";
const queryClient = new QueryClient();
const adapter = new WagmiAdapter({ networks: [mainnet], projectId });
createAppKit({ adapters: [adapter], networks: [mainnet], projectId });

export function App() {
  return (
    <WagmiProvider config={adapter.wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <appkit-button />
      </QueryClientProvider>
    </WagmiProvider>
  );
}

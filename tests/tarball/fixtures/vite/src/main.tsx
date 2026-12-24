import { VERSION as CONFIG_VERSION } from "@cropskit/core/config";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createConfig, http, injected, WagmiProvider } from "wagmi";
import { mainnet, sepolia } from "wagmi/chains";
import { Wallet } from "./wallet";

const config = createConfig({
  chains: [mainnet, sepolia],
  connectors: [injected()],
  ssr: true,
  transports: { [mainnet.id]: http(), [sepolia.id]: http() },
});
const queryClient = new QueryClient();
const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");

createRoot(root).render(
  <StrictMode>
    <WagmiProvider config={config} reconnectOnMount={false}>
      <QueryClientProvider client={queryClient}>
        <main data-config-version={CONFIG_VERSION}>
          <Wallet />
        </main>
      </QueryClientProvider>
    </WagmiProvider>
  </StrictMode>,
);

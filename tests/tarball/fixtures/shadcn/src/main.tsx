import "./index.css";
import { ConnectButton as Kit } from "@cropskit/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createConfig, http, WagmiProvider } from "wagmi";
import { base, mainnet } from "wagmi/chains";
import { ConnectButton } from "@/components/cropskit-connect";
import { NetworkSwitcher } from "@/components/cropskit-network";

const config = createConfig({
  chains: [mainnet, base],
  ssr: true,
  transports: { [mainnet.id]: http(), [base.id]: http() },
});
const queryClient = new QueryClient();
const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");

createRoot(root).render(
  <StrictMode>
    <WagmiProvider config={config} reconnectOnMount={false}>
      <QueryClientProvider client={queryClient}>
        <header>
          <Kit />
        </header>
        <main>
          <ConnectButton />
          <NetworkSwitcher chainId={base.id} />
        </main>
      </QueryClientProvider>
    </WagmiProvider>
  </StrictMode>,
);

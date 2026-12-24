import { VERSION } from "@cropskit/core";
import { VERSION as CONFIG_VERSION } from "@cropskit/core/config";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { createConfig, http, WagmiProvider } from "wagmi";
import { mainnet } from "wagmi/chains";

const config = createConfig({ chains: [mainnet], transports: { [mainnet.id]: http() } });
const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");

createRoot(root).render(
  <WagmiProvider config={config}>
    <QueryClientProvider client={new QueryClient()}>
      <main data-config-version={CONFIG_VERSION} data-client-version={VERSION} />
    </QueryClientProvider>
  </WagmiProvider>,
);

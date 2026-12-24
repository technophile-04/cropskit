import "./index.css";
import { pairingConnector } from "@cropskit/core/pairing";
import { ConnectButton as Kit } from "@cropskit/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createConfig, http, WagmiProvider } from "wagmi";
import { base, mainnet } from "wagmi/chains";
import { ConnectButton } from "@/components/cropskit-connect";
import { NetworkSwitcher } from "@/components/cropskit-network";

/** Nobody ever scans its codes, and they do not last. */
const phone = pairingConnector({
  name: "Phone",
  transport: {
    id: "phone",
    connect: ({ onUri }) =>
      new Promise(() => {
        const expiry = Math.floor(Date.now() / 1_000) + 6;
        onUri(`wc:1@2?expiryTimestamp=${expiry}&symKey=${crypto.randomUUID()}`);
      }),
  },
});
/** An app that this device does not have. */
const missing = {
  id: "missing",
  name: "Missing",
  link: "https://missing.example/wc",
  website: "https://missing.example/",
};

const config = createConfig({
  chains: [mainnet, base],
  connectors: [phone],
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
          <Kit mobileWallets={[missing]} />
        </header>
        <main>
          <ConnectButton mobileWallets={[missing]} />
          <NetworkSwitcher chainId={base.id} />
        </main>
      </QueryClientProvider>
    </WagmiProvider>
  </StrictMode>,
);

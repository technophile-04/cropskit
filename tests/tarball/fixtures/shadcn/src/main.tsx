import "./index.css";
import { pairingConnector } from "@cropskit/core/pairing";
import {
  ConnectButton as Kit,
  AccountPanel as KitAccountPanel,
  ConnectPanel as KitConnectPanel,
} from "@cropskit/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createConfig, http, WagmiProvider } from "wagmi";
import { base, mainnet } from "wagmi/chains";
import { AccountPanel } from "@/components/cropskit-account";
import { ConnectButton, ConnectPanel } from "@/components/cropskit-connect";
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

/** With `?names`, a chain that the test answers for, where accounts have names and a balance. */
const search = new URLSearchParams(location.search);
const hasNames = search.has("names");
/** Some chains end the address of their explorer with a slash. */
const ethereum = {
  ...mainnet,
  blockExplorers: { default: { name: "Explorer", url: "https://explorer.example/" } },
};

const config = createConfig({
  chains: [ethereum, base],
  connectors: [phone],
  // The test answers plain requests, not a multicall.
  batch: { multicall: !hasNames },
  ssr: true,
  transports: {
    [mainnet.id]: http(hasNames ? `${location.origin}/rpc` : undefined),
    [base.id]: http(),
  },
});
const queryClient = new QueryClient();
const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");

/** With `?panels=kit` or `?panels=block`, a page with the panels of one of them and nothing else. */
const panels = {
  kit: (
    <>
      <KitConnectPanel mobileWallets={[missing]} />
      <KitAccountPanel />
    </>
  ),
  block: (
    <>
      <ConnectPanel mobileWallets={[missing]} />
      <AccountPanel />
    </>
  ),
}[search.get("panels") ?? ""];

const buttons = (
  <>
    <header>
      <Kit mobileWallets={[missing]} />
    </header>
    <main>
      <ConnectButton mobileWallets={[missing]} resolveEns={hasNames} showBalance={hasNames} />
      <NetworkSwitcher chainId={base.id} />
    </main>
  </>
);

createRoot(root).render(
  <StrictMode>
    <WagmiProvider config={config} reconnectOnMount={false}>
      <QueryClientProvider client={queryClient}>{panels ?? buttons}</QueryClientProvider>
    </WagmiProvider>
  </StrictMode>,
);

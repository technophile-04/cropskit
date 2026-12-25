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
import { createConfig, custom, http, WagmiProvider } from "wagmi";
import { base, mainnet } from "wagmi/chains";
import { AccountPanel } from "@/components/cropskit-account";
import { ConnectButton, ConnectPanel } from "@/components/cropskit-connect";
import { NetworkSwitcher } from "@/components/cropskit-network";
import { ens } from "./ens";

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

/** With `?owner=0x…`, a chain where every account claims `alice.eth`, which belongs to that one. */
const search = new URLSearchParams(location.search);
const owner = search.get("owner");
const hasNames = owner !== null;
const names = ens({ claims: "alice.eth", owner: owner as `0x${string}` });
const inMemory = custom({
  request: async (request) =>
    request.method === "eth_getBalance" ? "0x14d1120d7b160000" : names(request),
});
/** Some chains end the address of their explorer with a slash. */
const ethereum = {
  ...mainnet,
  blockExplorers: { default: { name: "Explorer", url: "https://explorer.example/" } },
};

const config = createConfig({
  chains: [ethereum, base],
  connectors: [phone],
  // The chain in memory answers plain requests, not a multicall.
  batch: { multicall: !hasNames },
  ssr: true,
  transports: { [mainnet.id]: hasNames ? inMemory : http(), [base.id]: http() },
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

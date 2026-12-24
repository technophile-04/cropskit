import "@cropskit/ui/styles.css";
import "./preview.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createConfig, createStorage, http, WagmiProvider } from "wagmi";
import { base, mainnet, sepolia } from "wagmi/chains";
import { isScenario, SCENARIOS } from "../scenarios.ts";
import { simulatedChain } from "./chain.ts";
import { DemoApp } from "./demo-app.tsx";
import { click, installLabControls, report } from "./lab-link.ts";
import { RealWalletsBar } from "./real-wallets-bar.tsx";
import { type Memory, realWallets, walletsFor } from "./wallets.ts";

const query = new URLSearchParams(location.search);
const asked = query.get("scenario");
const scenario = isScenario(asked) ? asked : "form";
/** With an id, codes go through WalletConnect's own relay and any phone can scan them. */
const projectId = query.get("projectId") ?? undefined;
/**
 * Only the user's own wallets, nothing simulated. The lab opens it as a page of its own, because
 * many extensions, such as Rainbow and Phantom, stay out of frames.
 */
const isReal = query.has("real");
const scheme = query.get("theme") === "dark" ? "dark" : "light";
// In the lab's frame, the lab does this.
if (isReal) document.documentElement.className = scheme;

if (projectId === undefined && !isReal) {
  await import("../../../../packages/walletconnect/test/relay.ts");
  // The SDK also asks WalletConnect about this website. A simulation has no business there.
  const policy = document.createElement("meta");
  policy.httpEquiv = "Content-Security-Policy";
  policy.content = "frame-src 'none'; connect-src 'self' ws:";
  document.head.append(policy);
  // Browsers keep quiet about a blocked frame, and the SDK would wait five seconds for it.
  new MutationObserver((changes) => {
    for (const frame of changes.flatMap(({ addedNodes }) => [...addedNodes]))
      if (frame instanceof HTMLIFrameElement) frame.dispatchEvent(new Event("error"));
  }).observe(document.body, { childList: true });
}

const storage = createStorage({ key: "bug-lab", storage: sessionStorage });
const run = query.get("run") ?? "";
// Reloading the same run is the same visitor coming back. A new run is a new visitor.
const isBack = sessionStorage.getItem("bug-lab-run") === run;
const isConnected = !sessionStorage.getItem("bug-lab.store")?.includes('"current":null');
const memory: Memory = isBack ? (isConnected ? "approved" : "revoked") : undefined;
const wallets = isReal ? realWallets(projectId) : walletsFor(scenario, projectId, memory);
if (!isBack) {
  sessionStorage.setItem("bug-lab-run", run);
  for (const key of Object.keys(sessionStorage))
    if (key.startsWith("bug-lab.")) sessionStorage.removeItem(key);
  if (wallets.recent !== undefined) await storage.setItem("recentConnectorId", wallets.recent);
}

const transport = isReal ? http() : simulatedChain();
const config = createConfig({
  chains: [mainnet, base, sepolia],
  transports: { [mainnet.id]: transport, [base.id]: transport, [sepolia.id]: transport },
  connectors: wallets.connectors,
  // The simulated chain answers plain requests, not a multicall.
  batch: { multicall: isReal },
  multiInjectedProviderDiscovery: wallets.discovers ?? false,
  ssr: true,
  storage,
});
const queryClient = new QueryClient();
const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");

createRoot(root).render(
  <StrictMode>
    <WagmiProvider config={config} reconnectOnMount={false}>
      <QueryClientProvider client={queryClient}>
        {isReal && <RealWalletsBar scheme={scheme} />}
        <DemoApp
          ensName={["account", "receive"].includes(scenario) ? "atg.eth" : undefined}
          isSimulated={!isReal}
        />
      </QueryClientProvider>
    </WagmiProvider>
  </StrictMode>,
);
if (!isReal) installLabControls(config);
report(config);
for (const slot of isReal || isBack ? [] : SCENARIOS[scenario].clicks) await click(slot);

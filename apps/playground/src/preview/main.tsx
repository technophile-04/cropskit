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
/**
 * Only the user's own wallets, nothing simulated. The lab opens it as a page of its own, because
 * many extensions, such as Rainbow and Phantom, stay out of frames.
 */
const isReal = query.has("real");
const scheme = query.get("theme") === "dark" ? "dark" : "light";
// In the lab's frame, the lab does this.
if (isReal) document.documentElement.className = scheme;

if (!isReal) {
  await import("../../../../packages/walletconnect/test/relay.ts");
  // The SDK also asks WalletConnect about this website. A simulation has no business there.
  const policy = document.createElement("meta");
  policy.httpEquiv = "Content-Security-Policy";
  policy.content = "frame-src 'none'; connect-src 'self' ws:";
  document.head.append(policy);
  // Browsers keep quiet about a blocked frame, and the SDK would wait five seconds for it.
  const refused = new WeakSet<Node>();
  new MutationObserver((changes) => {
    for (const frame of changes.flatMap(({ addedNodes }) => [...addedNodes])) {
      if (!(frame instanceof HTMLIFrameElement) || refused.has(frame)) continue;
      refused.add(frame);
      frame.dispatchEvent(new Event("error"));
      // The SDK removed it just now, and does so again after those five seconds, which throws if it is
      // gone. Delete this once `Verify.register` in `@walletconnect/core` stops its timer on an error.
      document.body.append(frame);
    }
  }).observe(document.body, { childList: true });
}

/** Reloading the same run is the same visitor coming back. A new run is a new visitor. */
function startVisit(run: string) {
  const isBack = sessionStorage.getItem("bug-lab-run") === run;
  const isConnected = !sessionStorage.getItem("bug-lab.store")?.includes('"current":null');
  if (!isBack) {
    sessionStorage.setItem("bug-lab-run", run);
    for (const key of Object.keys(sessionStorage))
      if (key.startsWith("bug-lab.")) sessionStorage.removeItem(key);
  }
  return {
    isBack,
    isConnected,
    storage: createStorage({ key: "bug-lab", storage: sessionStorage }),
  };
}

/** Runs when the visitor leaves for good. A page that the browser keeps goes on where it was. */
function onLeave(cleanUp: () => void): void {
  window.addEventListener("pagehide", ({ persisted }) => {
    if (!persisted) cleanUp();
  });
}

const { isBack, isConnected, storage } = startVisit(query.get("run") ?? "");
const memory: Memory = isBack ? (isConnected ? "approved" : "revoked") : undefined;
// A simulation has no use for a project of WalletConnect: a real phone must never pair with it.
const wallets = isReal
  ? realWallets(query.get("projectId") ?? undefined)
  : walletsFor(scenario, memory);
if (!isBack && wallets.recent !== undefined)
  await storage.setItem("recentConnectorId", wallets.recent);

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
const container = document.getElementById("root");
if (!container) throw new Error("Missing #root");

const root = createRoot(container);
root.render(
  <StrictMode>
    <WagmiProvider config={config} reconnectOnMount={false}>
      <QueryClientProvider client={queryClient}>
        {isReal && <RealWalletsBar scheme={scheme} />}
        <DemoApp
          ensName={!isReal && ["account", "receive"].includes(scenario) ? "atg.eth" : undefined}
          isSimulated={!isReal}
        />
      </QueryClientProvider>
    </WagmiProvider>
  </StrictMode>,
);
onLeave(() => {
  root.unmount();
  wallets.dispose?.();
});
if (!isReal) installLabControls(config);
report(config, { isReturning: isBack && isConnected });
// Each click opens what the next one is in.
// react-doctor-disable-next-line react-doctor/async-await-in-loop
for (const slot of isReal || isBack ? [] : SCENARIOS[scenario].clicks) await click(slot);

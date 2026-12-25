import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { createConfig, http, WagmiProvider } from "wagmi";
import { mainnet } from "wagmi/chains";
import { CommandButton } from "../../apps/web/src/components/playground/styles/command.tsx";

afterEach(() => vi.unstubAllGlobals());

test("the Command style of the homepage renders on a server, as in an app that copies it", () => {
  vi.stubGlobal("navigator", undefined);
  const config = createConfig({
    chains: [mainnet],
    transports: { [mainnet.id]: http() },
    ssr: true,
  });
  const html = renderToString(
    <WagmiProvider config={config} reconnectOnMount={false}>
      <QueryClientProvider client={new QueryClient()}>
        <CommandButton />
      </QueryClientProvider>
    </WagmiProvider>,
  );
  expect(html).toContain("<kbd>Ctrl K</kbd>");
});

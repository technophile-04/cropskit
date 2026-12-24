import { wallet } from "@cropskit/core/config";
import { createConfig, http, injected } from "wagmi";
import { mainnet } from "wagmi/chains";

export const config = createConfig({
  chains: [mainnet],
  connectors: [wallet(injected(), { group: "installed" })],
  ssr: true,
  transports: { [mainnet.id]: http() },
});

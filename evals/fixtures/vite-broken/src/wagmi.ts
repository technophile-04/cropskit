import { createConfig, http, injected } from "wagmi";
import { mainnet } from "wagmi/chains";

export const config = createConfig({
  chains: [mainnet],
  connectors: [injected(), injected({ target: "metaMask" })],
  transports: { [mainnet.id]: http() },
});

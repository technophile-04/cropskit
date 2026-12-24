import { createConfig, http, injected } from "wagmi";
import { mainnet, sepolia } from "wagmi/chains";

export const createAppConfig = () =>
  createConfig({
    chains: [mainnet, sepolia],
    connectors: [injected()],
    ssr: true,
    transports: { [mainnet.id]: http(), [sepolia.id]: http() },
  });

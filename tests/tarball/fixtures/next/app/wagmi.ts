import { wallet } from "@cropskit/core/config";
import { cookieStorage, createConfig, createStorage, http, injected } from "wagmi";
import { mainnet, sepolia } from "wagmi/chains";

/** Called for each request on the server, and once in the browser. */
export const createAppConfig = () =>
  createConfig({
    chains: [mainnet, sepolia],
    connectors: [wallet(injected(), { group: "installed" })],
    ssr: true,
    storage: createStorage({ storage: cookieStorage }),
    transports: { [mainnet.id]: http(), [sepolia.id]: http() },
  });

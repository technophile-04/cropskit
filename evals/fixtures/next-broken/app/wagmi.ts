import { wallet } from "@cropskit/core";
import { cookieStorage, createConfig, createStorage, http, injected } from "wagmi";
import { mainnet } from "wagmi/chains";

export const createAppConfig = () =>
  createConfig({
    chains: [mainnet],
    connectors: [wallet(injected(), { group: "installed" })],
    storage: createStorage({ storage: cookieStorage }),
    transports: { [mainnet.id]: http() },
  });

import { walletConnectWallet } from "@cropskit/walletconnect";
import { cookieStorage, createConfig, createStorage, http } from "wagmi";
import { mainnet, sepolia } from "wagmi/chains";

/** Called for each request on the server, and once in the browser. */
export const createAppConfig = () =>
  createConfig({
    chains: [mainnet, sepolia],
    connectors: [walletConnectWallet({ projectId: "00000000000000000000000000000000" })],
    ssr: true,
    storage: createStorage({ storage: cookieStorage }),
    transports: { [mainnet.id]: http(), [sepolia.id]: http() },
  });

import { createConfig, http } from "wagmi";
import { mainnet } from "wagmi/chains";

export const config = createConfig({
  chains: [mainnet],
  ssr: true,
  transports: { [mainnet.id]: http() },
});

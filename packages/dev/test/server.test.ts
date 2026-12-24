import { projectWalletState, restoreSession } from "@cropskit/core";
import { devWallet, getDevPrivateKey } from "@cropskit/dev";
import { createConfig, http } from "@wagmi/core";
import { foundry } from "viem/chains";
import { expect, test } from "vite-plus/test";

test("a server can build the same config, and has no key", async () => {
  expect(typeof window).toBe("undefined");
  const config = createConfig({
    chains: [foundry],
    connectors: [devWallet()],
    ssr: true,
    transports: { [foundry.id]: http() },
  });
  await restoreSession(config);
  expect(projectWalletState(config).status).toBe("disconnected");
  expect(getDevPrivateKey()).toBeUndefined();
});

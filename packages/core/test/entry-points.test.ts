import { createConfig } from "@wagmi/core";
import { mockWallet } from "@cropskit/testing";
import { http } from "viem";
import { mainnet } from "viem/chains";
import { expect, test, vi } from "vite-plus/test";

const RIGGED = ["window", "document", "localStorage", "sessionStorage", "indexedDB", "navigator"];

const config = createConfig({
  chains: [mainnet],
  transports: { [mainnet.id]: http() },
  connectors: [mockWallet()],
  storage: null,
});

test.each(["@cropskit/core", "@cropskit/core/config"])(
  "%s loads and works on a server without touching browser globals",
  async (entry) => {
    for (const name of RIGGED)
      Object.defineProperty(globalThis, name, {
        configurable: true,
        get() {
          throw new Error(`${name} was read on the server`);
        },
      });
    vi.resetModules();

    const core: typeof import("@cropskit/core/config") = await import(entry);

    expect(core.VERSION).toMatch(/^\d+\./);
    expect(core.normalizeError({ code: 4001 }).toJSON().code).toBe("E_USER_REJECTED");
    expect(core.wallet(mockWallet(), { listed: false })).toBeTypeOf("function");
    expect(core.orderWallets(config).map((connector) => core.getWalletMeta(connector))).toEqual([
      { presents: "inline", listed: true },
    ]);
  },
);

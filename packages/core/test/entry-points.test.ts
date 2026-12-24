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

test("@cropskit/core/pairing loads and creates connectors on a server without browser globals", async () => {
  vi.resetModules();
  const { encodeQr, pairingConnector, renderQrSvg } = await import("@cropskit/core/pairing");
  const connect = vi.fn(() => Promise.reject(new Error("Paired on the server.")));
  const connector = pairingConnector({ name: "Phone", transport: { id: "phone", connect } });
  // oxlint-disable-next-line no-underscore-dangle -- `createConfig` itself looks for a `window`.
  config._internal.connectors.setup(connector);
  expect(renderQrSvg(encodeQr("wc:"))).toMatch(/^<svg /);
  expect(connect).not.toHaveBeenCalled();
});

test("@cropskit/core/session loads and creates connectors on a server without browser globals", async () => {
  vi.resetModules();
  const { sessionConnector } = await import("@cropskit/core/session");
  const session = {
    restore: vi.fn(async () => null),
    login: vi.fn(() => Promise.reject(new Error("Logged in on the server."))),
    logout: vi.fn(async () => {}),
    subscribe: () => () => {},
  };
  // oxlint-disable-next-line no-underscore-dangle -- `createConfig` itself looks for a `window`.
  config._internal.connectors.setup(sessionConnector({ id: "vendor", name: "Vendor", session }));
  expect(session.restore).not.toHaveBeenCalled();
  expect(session.login).not.toHaveBeenCalled();
});

test("@cropskit/core/capabilities loads on a server without browser globals", async () => {
  vi.resetModules();
  const { getAtomicStatus } = await import("@cropskit/core/capabilities");
  expect(getAtomicStatus({ atomic: { status: "ready" } })).toBe("ready");
});

test("@cropskit/core/siwe verifies on a server without browser globals", async () => {
  vi.resetModules();
  const { verifySiwePayload } = await import("@cropskit/core/siwe");
  const payload = { message: "", signature: "0x", domain: "app.example", nonce: "abcdef12" };
  expect(await verifySiwePayload([], payload)).toEqual({ valid: false, reason: "malformed" });
});

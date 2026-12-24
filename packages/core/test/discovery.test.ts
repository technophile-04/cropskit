import { type CreateConnectorFn, createConfig, injected } from "@wagmi/core";
import { orderWallets, wallet } from "@cropskit/core";
import { mockWallet } from "@cropskit/testing";
import { http } from "viem";
import { mainnet } from "viem/chains";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

beforeEach(() => void vi.stubGlobal("window", new EventTarget()));
afterEach(() => void vi.unstubAllGlobals());

const appWith = (...connectors: CreateConnectorFn[]) =>
  createConfig({
    chains: [mainnet],
    transports: { [mainnet.id]: http() },
    connectors,
    storage: null,
  });

/** Installs an extension that announces itself over EIP-6963. */
const install = (rdns: string) => mockWallet({ rdns, name: rdns }).announce();

/** The ids a picker would show, top to bottom. */
const picker = (config: ReturnType<typeof appWith>, recentConnectorId?: string | null) =>
  orderWallets(config, { recentConnectorId }).map(({ id }) => id);

describe("picker order", () => {
  test("puts installed wallets above everything the app configured", () => {
    const config = appWith(mockWallet({ id: "passkey" }), mockWallet({ id: "qr" }));
    install("org.example.one");
    install("org.example.two");
    expect(picker(config)).toEqual(["org.example.one", "org.example.two", "passkey", "qr"]);
  });

  test("puts the most recently used wallet first among the installed ones", () => {
    const config = appWith(mockWallet({ id: "qr" }));
    install("org.example.one");
    install("org.example.two");
    expect(picker(config, "org.example.two")).toEqual(["org.example.two", "org.example.one", "qr"]);
  });

  test("keeps a recently used remote wallet below installed ones, but above its peers", () => {
    const config = appWith(mockWallet({ id: "passkey" }), mockWallet({ id: "qr" }));
    install("org.example.one");
    expect(picker(config, "qr")).toEqual(["org.example.one", "qr", "passkey"]);
  });

  test("ignores a recently used wallet that is gone", () => {
    expect(picker(appWith(mockWallet({ id: "qr" })), "org.example.uninstalled")).toEqual(["qr"]);
    expect(picker(appWith(mockWallet({ id: "qr" })), null)).toEqual(["qr"]);
  });
});

describe("the legacy injected() fallback", () => {
  test("leads the list while no wallet has announced itself", () => {
    expect(picker(appWith(mockWallet({ id: "qr" }), injected()))).toEqual(["injected", "qr"]);
  });

  test("disappears as soon as one does", () => {
    const config = appWith(injected());
    install("org.example.one");
    expect(picker(config)).toEqual(["org.example.one"]);
  });

  test("stays away when the only announced wallet has a configured connector", () => {
    // wagmi adds no connector of its own for this announcement.
    install("org.example.one");
    const config = appWith(injected(), mockWallet({ id: "one-sdk", rdns: "org.example.one" }));
    expect(picker(config)).toEqual(["one-sdk"]);
  });
});

describe("duplicates", () => {
  test("collapse into one row when a catalog entry, a custom connector and an extension share an rdns", () => {
    install("org.example.one");
    const config = appWith(
      mockWallet({ id: "catalog", rdns: "org.example.one" }),
      mockWallet({ id: "custom", rdns: ["org.example.one", "org.example.one.mobile"] }),
    );
    expect(picker(config)).toEqual(["catalog"]);
    expect(picker(config, "custom")).toEqual(["custom"]);
  });

  test("collapse when an extension announces itself twice", () => {
    install("org.example.one");
    install("org.example.one");
    expect(picker(appWith())).toEqual(["org.example.one"]);
  });

  test("count as installed once their extension announces itself", () => {
    install("org.example.one");
    const config = appWith(
      mockWallet({ id: "qr" }),
      mockWallet({ id: "one-sdk", rdns: "org.example.one" }),
    );
    expect(picker(config)).toEqual(["one-sdk", "qr"]);
  });

  test("are never inferred from a name", () => {
    const config = appWith(
      mockWallet({ id: "a", name: "Same Name" }),
      mockWallet({ id: "b", name: "Same Name" }),
    );
    expect(picker(config)).toEqual(["a", "b"]);
  });
});

describe("unlisted wallets", () => {
  test("stay out of the picker, but remain in the wagmi config", () => {
    const config = appWith(wallet(mockWallet({ id: "iframe" }), { listed: false }));
    expect(picker(config)).toEqual([]);
    expect(config.connectors.map(({ id }) => id)).toEqual(["iframe"]);
  });

  test("do not hide a listed wallet with the same rdns", () => {
    const config = appWith(
      wallet(mockWallet({ id: "hidden", rdns: "org.example.one" }), { listed: false }),
      mockWallet({ id: "shown", rdns: "org.example.one" }),
    );
    expect(picker(config)).toEqual(["shown"]);
  });
});

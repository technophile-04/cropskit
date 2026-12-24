import { type CreateConnectorFn, createConfig, injected } from "@wagmi/core";
import { getWalletMeta, wallet } from "@cropskit/core";
import { mockWallet } from "@cropskit/testing";
import { http } from "viem";
import { mainnet } from "viem/chains";
import { expect, test } from "vite-plus/test";

/** The connector as an app sees it, after `createConfig` has copied and extended it. */
function registered(connectorFn: CreateConnectorFn) {
  const config = createConfig({
    chains: [mainnet],
    transports: { [mainnet.id]: http() },
    connectors: [connectorFn],
    storage: null,
  });
  const [connector] = config.connectors;
  if (!connector) throw new Error("The connector was not registered");
  return connector;
}

test("metadata given to wallet() is readable from the wagmi connector", () => {
  const connector = registered(
    wallet(mockWallet(), { presents: "external", group: "social", listed: false }),
  );
  expect(getWalletMeta(connector)).toEqual({
    presents: "external",
    group: "social",
    listed: false,
  });
});

test("an unwrapped connector is listed and presents inline", () => {
  expect(getWalletMeta(registered(mockWallet()))).toEqual({ presents: "inline", listed: true });
});

test("an unwrapped browser wallet belongs to the installed group", () => {
  expect(getWalletMeta(registered(injected())).group).toBe("installed");
});

test("fields left out of wallet() keep their defaults", () => {
  expect(getWalletMeta(registered(wallet(injected(), { listed: false })))).toEqual({
    presents: "inline",
    group: "installed",
    listed: false,
  });
});

test("wrapping again overrides only the fields it names", () => {
  const preset = wallet(mockWallet(), { presents: "external", group: "social" });
  expect(getWalletMeta(registered(wallet(preset, { group: "passkey" })))).toEqual({
    presents: "external",
    group: "passkey",
    listed: true,
  });
});

test("wrapping leaves the connector's own behaviour alone", async () => {
  const connector = registered(wallet(mockWallet({ id: "mine", isAuthorized: true }), {}));
  expect(connector.id).toBe("mine");
  await expect(connector.isAuthorized()).resolves.toBe(true);
});

import {
  buildDeepLinkHref,
  type DeepLinkWallet,
  defineDeepLinkWallet,
  getInstallUrl,
} from "@cropskit/walletconnect/catalog";
import * as catalog from "@cropskit/walletconnect/catalog";
import { describe, expect, test, vi } from "vite-plus/test";

const URI = "wc:7f6e504b@2?relay-protocol=irn&symKey=587d5484&expiryTimestamp=1798096214";
const ENCODED = encodeURIComponent(URI);

const isWallet = (value: unknown): value is DeepLinkWallet =>
  typeof value === "object" && value !== null && "link" in value;
const wallets: DeepLinkWallet[] = Object.values(catalog).filter(isWallet);

/** The start of each link, and the store pages, as checked against each wallet's own sources. */
const EXPECTED = {
  rainbow: ["https://rnbwapp.com/wc", "1457119021", "me.rainbow"],
  metaMask: ["https://metamask.app.link/wc", "1438144202", "io.metamask"],
  base: ["https://go.cb-w.com/wc", "1278383455", "org.toshi"],
  rabby: ["rabby://wc", "6474381673", "com.debank.rabbymobile"],
  ambire: ["ambire://wc", "6444863857", "com.ambire.wallet"],
  zerion: ["https://wallet.zerion.io/wc", "1456732565", "io.zerion.android"],
  family: ["familywallet://wc", "1606779267", undefined],
  safe: ["safe://wc", "6748754793", "global.safe.mobileapp"],
  uniswap: ["https://uniswap.org/app/wc", "6443944476", "com.uniswap.mobile"],
  phantom: ["phantom://wc", "1598432977", "app.phantom"],
  trust: ["trust://wc", "1288339409", "com.wallet.crypto.trustapp"],
  ledger: ["ledgerlive://wc", "1361671700", "com.ledger.live"],
  imToken: ["imtokenv2://wc", "1384798940", "im.token.app"],
  oneInch: ["https://wallet.1inch.io/wc", "1546049391", "io.oneinch.android"],
  okx: ["okxwallet://main/wc", "6743309484", "com.okx.wallet"],
};

describe("the catalog", () => {
  test.each(Object.entries(EXPECTED))("links to %s", (id, [link, appStoreId, playStoreId]) => {
    const wallet = wallets.find((entry) => entry.id === id);
    if (!wallet) throw new Error(`The catalog has no ${id}.`);
    for (const platform of ["ios", "android"] as const)
      expect(buildDeepLinkHref(wallet, URI, platform)).toBe(`${link}?uri=${ENCODED}`);
    expect(getInstallUrl(wallet, "ios")).toBe(`https://apps.apple.com/app/id${appStoreId}`);
    expect(getInstallUrl(wallet, "android")).toBe(
      playStoreId && `https://play.google.com/store/apps/details?id=${playStoreId}`,
    );
  });

  test("holds nothing that this test does not check", () => {
    expect(wallets.map(({ id }) => id).toSorted()).toEqual(Object.keys(EXPECTED).toSorted());
  });

  test("brings every wallet's own icon along, so that showing one asks nobody for it", () => {
    for (const { id, icon = "" } of wallets) {
      expect(icon, id).toMatch(/^data:image\/(svg\+xml|webp)[;,]/);
      const addresses = icon.match(/https?:[^'"\s)]+/g) ?? [];
      expect(new Set(addresses), id).toEqual(
        new Set(icon.startsWith("data:image/svg") ? ["http://www.w3.org/2000/svg"] : []),
      );
    }
    expect(new Set(wallets.map(({ icon }) => icon)).size).toBe(wallets.length);
  });

  test("links to a desktop app only where there is one", () => {
    const linked = wallets.filter((wallet) => buildDeepLinkHref(wallet, URI, "desktop"));
    expect(linked.map(({ id }) => id).toSorted()).toEqual(["ledger", "safe"]);
    expect(buildDeepLinkHref(catalog.safe, URI, "desktop")).toBe(
      `https://app.safe.global/wc?uri=${ENCODED}`,
    );
    for (const wallet of wallets)
      expect(getInstallUrl(wallet, "desktop"), wallet.id).toMatch(/^https:\/\//);
  });
});

describe("a wallet of your own", () => {
  const mine = defineDeepLinkWallet({
    id: "mine",
    name: "My Wallet",
    link: "mywallet://wc",
    appStoreId: "123",
  });

  test("takes a few lines", () => {
    expect(buildDeepLinkHref(mine, URI, "ios")).toBe(`mywallet://wc?uri=${ENCODED}`);
    expect(getInstallUrl(mine, "ios")).toBe("https://apps.apple.com/app/id123");
  });

  test("has no install page where it names none", () => {
    expect(getInstallUrl(mine, "android")).toBeUndefined();
    expect(getInstallUrl(mine, "desktop")).toBeUndefined();
  });

  test.each(["javascript:alert(1)", "data:text/html,hi", "http://wallet.example/wc", "wallet"])(
    "cannot link to %s",
    (link) => {
      expect(() => defineDeepLinkWallet({ id: "bad", name: "Bad", link })).toThrow(/link/);
    },
  );
});

test("answers at once, without the network", () => {
  const fetch = vi.spyOn(globalThis, "fetch");
  // A string and not a promise: iOS opens an app only while it handles the tap itself.
  expect(buildDeepLinkHref(catalog.rainbow, URI, "ios")).toBeTypeOf("string");
  expect(fetch).not.toHaveBeenCalled();
});

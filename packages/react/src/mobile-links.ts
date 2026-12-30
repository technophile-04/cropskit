/**
 * A wallet app that a link can open. Entries of a Deep-Link Catalog, such as the one in
 * `@cropskit/walletconnect/catalog`, have this shape.
 */
export type MobileWallet = {
  id: string;
  name: string;
  /** A URL or a data URI. */
  icon?: string;
  /** What opens the app to pair, without the query. */
  link: string;
  /** The same for a computer, if the wallet pairs there too. */
  desktopLink?: string;
  appStoreId?: string;
  playStoreId?: string;
  website?: string;
};

export type MobileLink = {
  wallet: MobileWallet;
  /** Put it in the `href` of a real link. `undefined` while the pairing code is on its way. */
  href: string | undefined;
  installUrl: string | undefined;
};

type Platform = "ios" | "android" | "desktop";

function currentPlatform(): Platform {
  const { userAgent, maxTouchPoints } = navigator;
  if (/android/i.test(userAgent)) return "android";
  // An iPad says it is a Mac, but no Mac has a touchscreen.
  const isApple = /iphone|ipad/i.test(userAgent) || (/mac/i.test(userAgent) && maxTouchPoints > 1);
  return isApple ? "ios" : "desktop";
}

/** Needs a browser. */
export const isComputer = (): boolean => currentPlatform() === "desktop";

function installUrlOf(wallet: MobileWallet, platform: Platform): string | undefined {
  const { appStoreId, playStoreId, website } = wallet;
  if (platform === "ios" && appStoreId) return `https://apps.apple.com/app/id${appStoreId}`;
  if (platform === "android" && playStoreId)
    return `https://play.google.com/store/apps/details?id=${playStoreId}`;
  return website;
}

/**
 * The links that work on this device, for the pairing code in `uri`. Without one, they have no `href`
 * yet. Needs a browser.
 */
export function linksFor(
  wallets: readonly MobileWallet[],
  uri: string | undefined,
): readonly MobileLink[] {
  const platform = currentPlatform();
  return wallets.flatMap((wallet) => {
    const link = platform === "desktop" ? wallet.desktopLink : wallet.link;
    if (link === undefined) return [];
    const href = uri === undefined ? undefined : `${link}?uri=${encodeURIComponent(uri)}`;
    return [{ wallet, href, installUrl: installUrlOf(wallet, platform) }];
  });
}

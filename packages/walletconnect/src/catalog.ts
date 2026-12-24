/** Where a wallet runs: an iPhone or iPad, an Android device, or a computer. */
export type DeepLinkPlatform = "ios" | "android" | "desktop";

export type DeepLinkWallet = {
  id: string;
  name: string;
  /** What opens the mobile app to pair, without the query: `https://wallet.example/wc`. */
  link: string;
  /** The same for a computer, if the wallet pairs there too. */
  desktopLink?: string;
  /** The number in its App Store address. */
  appStoreId?: string;
  /** Its package name on Google Play. */
  playStoreId?: string;
  /** Where to get it on a computer. */
  website?: string;
};

/** Describes any wallet that can open a `wc:` URI. */
export function defineDeepLinkWallet(entry: DeepLinkWallet): DeepLinkWallet {
  for (const link of [entry.link, entry.desktopLink])
    if (link !== undefined && !/^(?!http:|javascript:|data:)[a-z][a-z\d+.-]*:\/\/\S+$/i.test(link))
      throw new Error(`The link of ${entry.name} must be an https or app link, not "${link}".`);
  return entry;
}

/**
 * The address that opens `wallet` to pair with `uri`, or `undefined` if it has none on `platform`.
 *
 * Put it in the `href` of a real link before the user taps. Safari does not open an app from a page
 * that waits for anything between the tap and the navigation.
 */
export function buildDeepLinkHref(
  wallet: DeepLinkWallet,
  uri: string,
  platform: DeepLinkPlatform,
): string | undefined {
  const link = platform === "desktop" ? wallet.desktopLink : wallet.link;
  return link && `${link}?uri=${encodeURIComponent(uri)}`;
}

/** Where to install `wallet`, for when the page is still visible about two seconds after the tap. */
export function getInstallUrl(
  wallet: DeepLinkWallet,
  platform: DeepLinkPlatform,
): string | undefined {
  const { appStoreId, playStoreId, website } = wallet;
  if (platform === "ios") return appStoreId && `https://apps.apple.com/app/id${appStoreId}`;
  if (platform === "android")
    return playStoreId && `https://play.google.com/store/apps/details?id=${playStoreId}`;
  return website;
}

export const rainbow: DeepLinkWallet = {
  id: "rainbow",
  name: "Rainbow",
  link: "https://rnbwapp.com/wc",
  appStoreId: "1457119021",
  playStoreId: "me.rainbow",
  website: "https://rainbow.me",
};

export const metaMask: DeepLinkWallet = {
  id: "metaMask",
  name: "MetaMask",
  link: "https://metamask.app.link/wc",
  appStoreId: "1438144202",
  playStoreId: "io.metamask",
  website: "https://metamask.com/download",
};

/** Formerly Coinbase Wallet. */
export const base: DeepLinkWallet = {
  id: "base",
  name: "Base",
  link: "https://go.cb-w.com/wc",
  appStoreId: "1278383455",
  playStoreId: "org.toshi",
  website: "https://www.coinbase.com/wallet/downloads",
};

export const rabby: DeepLinkWallet = {
  id: "rabby",
  name: "Rabby",
  link: "rabby://wc",
  appStoreId: "6474381673",
  playStoreId: "com.debank.rabbymobile",
  website: "https://rabby.io",
};

export const ambire: DeepLinkWallet = {
  id: "ambire",
  name: "Ambire",
  link: "ambire://wc",
  appStoreId: "6444863857",
  playStoreId: "com.ambire.wallet",
  website: "https://www.ambire.com",
};

export const zerion: DeepLinkWallet = {
  id: "zerion",
  name: "Zerion",
  link: "https://wallet.zerion.io/wc",
  appStoreId: "1456732565",
  playStoreId: "io.zerion.android",
  website: "https://zerion.io",
};

/** iPhone only. */
export const family: DeepLinkWallet = {
  id: "family",
  name: "Family",
  link: "familywallet://wc",
  appStoreId: "1606779267",
  website: "https://family.co",
};

export const safe: DeepLinkWallet = {
  id: "safe",
  name: "Safe",
  link: "safe://wc",
  desktopLink: "https://app.safe.global/wc",
  appStoreId: "6748754793",
  playStoreId: "global.safe.mobileapp",
  website: "https://app.safe.global",
};

export const uniswap: DeepLinkWallet = {
  id: "uniswap",
  name: "Uniswap Wallet",
  link: "https://uniswap.org/app/wc",
  appStoreId: "6443944476",
  playStoreId: "com.uniswap.mobile",
  website: "https://wallet.uniswap.org",
};

/** Its link follows the common pattern, but Phantom does not document one for WalletConnect. */
export const phantom: DeepLinkWallet = {
  id: "phantom",
  name: "Phantom",
  link: "phantom://wc",
  appStoreId: "1598432977",
  playStoreId: "app.phantom",
  website: "https://phantom.com/download",
};

export const trust: DeepLinkWallet = {
  id: "trust",
  name: "Trust Wallet",
  link: "trust://wc",
  appStoreId: "1288339409",
  playStoreId: "com.wallet.crypto.trustapp",
  website: "https://trustwallet.com/download",
};

export const ledger: DeepLinkWallet = {
  id: "ledger",
  name: "Ledger Live",
  link: "ledgerlive://wc",
  desktopLink: "ledgerlive://wc",
  appStoreId: "1361671700",
  playStoreId: "com.ledger.live",
  website: "https://www.ledger.com/ledger-live",
};

export const imToken: DeepLinkWallet = {
  id: "imToken",
  name: "imToken",
  link: "imtokenv2://wc",
  appStoreId: "1384798940",
  playStoreId: "im.token.app",
  website: "https://token.im",
};

export const oneInch: DeepLinkWallet = {
  id: "oneInch",
  name: "1inch",
  link: "https://wallet.1inch.io/wc",
  appStoreId: "1546049391",
  playStoreId: "io.oneinch.android",
  website: "https://1inch.com/wallet",
};

export const okx: DeepLinkWallet = {
  id: "okx",
  name: "OKX Wallet",
  link: "okxwallet://main/wc",
  appStoreId: "6743309484",
  playStoreId: "com.okx.wallet",
  website: "https://web3.okx.com",
};

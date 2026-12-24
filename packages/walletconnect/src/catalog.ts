/** Where a wallet runs: an iPhone or iPad, an Android device, or a computer. */
export type DeepLinkPlatform = "ios" | "android" | "desktop";

export type DeepLinkWallet = {
  id: string;
  name: string;
  /** Its app icon: a URL or a data URI. */
  icon?: string;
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

// The icons come from `@web3icons/core` and `walletbeat`; see `THIRD-PARTY-NOTICES.md`.
export const rainbow: DeepLinkWallet = {
  id: "rainbow",
  name: "Rainbow",
  icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24'><path fill='url(%23a)' d='M24 0H0v24h24z'/><path fill='url(%23b)' d='M4 7.6h1.2c6.2 0 11.2 5 11.2 11.2V20h2.4a1.2 1.2 0 0 0 1.2-1.2C20 10.6 13.4 4 5.2 4A1.2 1.2 0 0 0 4 5.2z'/><path fill='url(%23c)' d='M16.8 18.8H20a1.2 1.2 0 0 1-1.2 1.2h-2z'/><path fill='url(%23d)' d='M5.2 4v3.2H4v-2A1.2 1.2 0 0 1 5.2 4'/><path fill='url(%23e)' d='M4 7.2h1.2c6.4 0 11.6 5.2 11.6 11.6V20h-3.6v-1.2a8 8 0 0 0-8-8H4z'/><path fill='url(%23f)' d='M13.6 18.8h3.2V20h-3.2z'/><path fill='url(%23g)' d='M4 10.4V7.2h1.2v3.2z'/><path fill='url(%23h)' d='M4 12.4a1.2 1.2 0 0 0 1.2 1.2 5 5 0 0 1 5.2 5.2 1.2 1.2 0 0 0 1.2 1.2h2v-1.2a8.4 8.4 0 0 0-8.4-8.4H4z'/><path fill='url(%23i)' d='M10.4 18.8h3.2V20h-2a1.2 1.2 0 0 1-1.2-1.2'/><path fill='url(%23j)' d='M5.2 13.6A1.2 1.2 0 0 1 4 12.4v-2h1.2z'/><defs><radialGradient id='b' cx='0' cy='0' r='1' gradientTransform='rotate(-90 12 6.8)scale(14.7999)' gradientUnits='userSpaceOnUse'><stop offset='.8' stop-color='%23ff4000'/><stop offset='1' stop-color='%238754c9'/></radialGradient><radialGradient id='e' cx='0' cy='0' r='1' gradientTransform='rotate(-90 12 6.8)scale(11.5999)' gradientUnits='userSpaceOnUse'><stop offset='.7' stop-color='%23fff700'/><stop offset='1' stop-color='%23ff9901'/></radialGradient><radialGradient id='h' cx='0' cy='0' r='1' gradientTransform='rotate(-90 12 6.8)scale(8.39996)' gradientUnits='userSpaceOnUse'><stop offset='.6' stop-color='%230af'/><stop offset='1' stop-color='%2301da40'/></radialGradient><radialGradient id='i' cx='0' cy='0' r='1' gradientTransform='matrix(3.39998 0 0 9.06662 10.2 19.4)' gradientUnits='userSpaceOnUse'><stop stop-color='%230af'/><stop offset='1' stop-color='%2301da40'/></radialGradient><radialGradient id='j' cx='0' cy='0' r='1' gradientTransform='matrix(0 -3.39998 64.4737 0 4.6 13.8)' gradientUnits='userSpaceOnUse'><stop stop-color='%230af'/><stop offset='1' stop-color='%2301da40'/></radialGradient><linearGradient id='a' x1='12' x2='12' y1='0' y2='24' gradientUnits='userSpaceOnUse'><stop stop-color='%23174299'/><stop offset='1' stop-color='%23001e59'/></linearGradient><linearGradient id='c' x1='16.6' x2='20' y1='19.4' y2='19.4' gradientUnits='userSpaceOnUse'><stop stop-color='%23ff4000'/><stop offset='1' stop-color='%238754c9'/></linearGradient><linearGradient id='d' x1='4.6' x2='4.6' y1='4' y2='7.4' gradientUnits='userSpaceOnUse'><stop stop-color='%238754c9'/><stop offset='1' stop-color='%23ff4000'/></linearGradient><linearGradient id='f' x1='13.6' x2='16.8' y1='19.4' y2='19.4' gradientUnits='userSpaceOnUse'><stop stop-color='%23fff700'/><stop offset='1' stop-color='%23ff9901'/></linearGradient><linearGradient id='g' x1='4.6' x2='4.6' y1='10.4' y2='7.2' gradientUnits='userSpaceOnUse'><stop stop-color='%23fff700'/><stop offset='1' stop-color='%23ff9901'/></linearGradient></defs></svg>",
  link: "https://rnbwapp.com/wc",
  appStoreId: "1457119021",
  playStoreId: "me.rainbow",
  website: "https://rainbow.me",
};

export const metaMask: DeepLinkWallet = {
  id: "metaMask",
  name: "MetaMask",
  icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24'><path fill='%23fff' d='M24 0H0v24h24z'/><path fill='%23ff5c16' d='m18.9 19-3.4-1-2.6 1.4H11L8.5 18 5 19l-1-3.4 1-3.8-1-3.2 1-4 5.4 3.1h3.1L19 4.5l1 4-1 3.2 1 3.8z'/><path fill='%23ff5c16' d='m5 4.5 5.4 3.1-.2 2.2zm3.5 11 2.3 1.7-2.3.7zm2.2-2.9-.5-2.8-3 1.9.1 2 1.2-1zm8.2-8.1-5.4 3.1.2 2.2zm-3.4 11L13 17.2l2.4.7zm1.2-3.8-3-2-.4 3h2.2l1.1 1z'/><path fill='%23e34807' d='M8.5 18 5 19l-1-3.5h4.5zm2.1-5.4.7 4.1-.9-2.3-3.1-.7 1.2-1zm4.9 5.3 3.4 1 1-3.4h-4.4zm-2.2-5.3-.7 4.1 1-2.3 3-.7-1.1-1z'/><path fill='%23ff8d5d' d='m4 15.5 1-3.8h2.3v2l3.1.7 1 2.3-.6.5-2.3-1.7zm16 0-1.1-3.8h-2.2v2l-3.2.7-.9 2.3.5.5 2.4-1.7zm-6.5-7.9h-3l-.3 2.2 1.1 7h1.3l1.2-7z'/><path fill='%23661800' d='m5 4.5-1 4 1 3.2h2.3l2.9-2zm5 9H9l-.6.5 2 .4zm8.9-9 1 4-1 3.2h-2.2l-3-2zm-5 9h1l.6.5-2 .4zM13 18l.2-.9-.5-.5h-1.3l-.5.5.3.9'/><path fill='%23c0c4cd' d='M12.9 18v1.4H11v-1.3z'/><path fill='%23e7ebf6' d='m8.5 18 2.6 1.4v-1.3l-.3-.9zm7 0-2.6 1.4v-1.3l.2-.9z'/></svg>",
  link: "https://metamask.app.link/wc",
  appStoreId: "1438144202",
  playStoreId: "io.metamask",
  website: "https://metamask.com/download",
};

/** Formerly Coinbase Wallet. */
export const base: DeepLinkWallet = {
  id: "base",
  name: "Base",
  icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='3 3 18 18'><path fill='%2300f' d='M3 3h18v18H3z'/></svg>",
  link: "https://go.cb-w.com/wc",
  appStoreId: "1278383455",
  playStoreId: "org.toshi",
  website: "https://www.coinbase.com/wallet/downloads",
};

export const rabby: DeepLinkWallet = {
  id: "rabby",
  name: "Rabby",
  icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24'><path fill='url(%23a)' d='M24 0H0v24h24z'/><path fill='url(%23b)' d='M20 13c.5-1.4-2.6-5.5-5.5-7.2-1.9-1.3-3.8-1.1-4.2-.6-1 1.3 2.8 2.4 5.3 3.6a3 3 0 0 0-1.3 1.3c-1-1-3-2-5.4-1.3a5 5 0 0 0-3.5 3.5l-.4-.1q-.9 0-1 1c-.1 1 .5 1 1 1h5.7c-2.1 3.5-3.8 4-3.8 4.6s1.6.4 2.2.2c2.8-1 5.9-4.4 6.4-5.3 2.2.3 4 .3 4.4-.7'/><path fill='url(%23c)' fill-rule='evenodd' d='M15.6 8.8v-.3c0-.3-1.2-1.6-2.4-2.2q-2.6-1.1-3-.4c.3.7 1.8 1.4 3.4 2z'/><path fill='url(%23d)' fill-rule='evenodd' d='m13.6 15.9-1.1-.4q.7-1.4 0-2.8-.6-1.7-3-1.7c-1 0-3.5.4-3.5 2.6v.6h4.7l-1.8 2.5 1.6.4 1.3.3z'/><path fill='url(%23e)' d='M5.4 14q.1 2.4 3 2.5c1.8.2 3 .1 4.4.2 1.2.2 2.2.8 2.6.6s.2-1-.3-1.4q-.8-.9-3-1.2c.3-.8.2-2-.2-2.7q-1.2-1.5-3.5-1.2c-1.7.2-3.3 1-3 3.2'/><defs><linearGradient id='a' x1='8.7' x2='19.8' y1='11.7' y2='14.8' gradientUnits='userSpaceOnUse'><stop stop-color='%238697ff'/><stop offset='1' stop-color='%23abb7ff'/></linearGradient><linearGradient id='b' x1='8.7' x2='19.8' y1='11.7' y2='14.8' gradientUnits='userSpaceOnUse'><stop stop-color='%23fff'/><stop offset='1' stop-color='%23fff'/></linearGradient><linearGradient id='c' x1='17.9' x2='9.6' y1='11.5' y2='3.5' gradientUnits='userSpaceOnUse'><stop stop-color='%238697ff'/><stop offset='1' stop-color='%238697ff' stop-opacity='0'/></linearGradient><linearGradient id='d' x1='13.8' x2='6' y1='16.2' y2='11.9' gradientUnits='userSpaceOnUse'><stop stop-color='%238697ff'/><stop offset='1' stop-color='%238697ff' stop-opacity='0'/></linearGradient><linearGradient id='e' x1='9.4' x2='14.8' y1='11.7' y2='18.3' gradientUnits='userSpaceOnUse'><stop stop-color='%23fff'/><stop offset='1' stop-color='%23d1d8ff'/></linearGradient></defs></svg>",
  link: "rabby://wc",
  appStoreId: "6474381673",
  playStoreId: "com.debank.rabbymobile",
  website: "https://rabby.io",
};

export const ambire: DeepLinkWallet = {
  id: "ambire",
  name: "Ambire",
  icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 329 494'><defs><linearGradient id='a' x1='1' x2='0' y1='1' y2='0' gradientUnits='objectBoundingBox'><stop offset='0' stop-color='%236000ff'/><stop offset='1' stop-color='%234900c3'/><stop offset='1' stop-color='%23320086'/></linearGradient><linearGradient id='b' x1='0' x2='0' y1='0' y2='1' gradientUnits='objectBoundingBox'><stop offset='0' stop-color='%236a0aff'/><stop offset='0' stop-color='%23892aff'/><stop offset='0' stop-color='%236a0aff'/><stop offset='1' stop-color='%23a94aff'/><stop offset='1' stop-color='%23a94aff'/></linearGradient><linearGradient id='c' x1='0' x2='1' y1='0' y2='1' gradientUnits='objectBoundingBox'><stop offset='0' stop-color='%239335fe'/><stop offset='0' stop-color='%23a954fe'/><stop offset='1' stop-color='%23bf73ff'/></linearGradient><linearGradient id='d' x1='1' x2='0' y1='0' y2='1' gradientUnits='objectBoundingBox'><stop offset='0' stop-color='%236a0aff'/><stop offset='1' stop-color='%238c2dff'/><stop offset='1' stop-color='%23af50ff'/><stop offset='1' stop-color='%23af50ff'/></linearGradient><linearGradient id='e' x1='0' x2='1' y1='0' y2='1' gradientUnits='objectBoundingBox'><stop offset='0' stop-color='%236000ff'/><stop offset='1' stop-color='%233e00a5'/></linearGradient><linearGradient id='f' x1='-1' x2='1' y1='1' y2='1' gradientUnits='objectBoundingBox'><stop offset='0' stop-color='%239838ff'/><stop offset='0' stop-color='%23af50ff'/><stop offset='1' stop-color='%236000ff'/></linearGradient><linearGradient id='g' x1='0' x2='1' y1='0' y2='1' gradientUnits='objectBoundingBox'><stop offset='0' stop-color='%236f0fff'/><stop offset='1' stop-color='%23a94aff'/><stop offset='1' stop-color='%23a94aff'/></linearGradient><linearGradient id='h' x1='0' x2='1' y1='0' y2='1' gradientUnits='objectBoundingBox'><stop offset='0' stop-color='%23ae60ff'/><stop offset='0' stop-color='%23b669ff'/><stop offset='1' stop-color='%23bf73ff'/></linearGradient></defs><path fill='%236000ff' d='m264 186 65 138-1 5-171 164-3-1V341l107-104 2-3v-48z'/><path fill='url(%23a)' fill-rule='evenodd' d='M570 344v151a2 2 0 0 0 3 2l171-165v-4l-66-88Z' transform='translate(-416 -3)'/><path fill='url(%23b)' fill-rule='evenodd' d='M680 188v48l-1 2 67 90v-2z' transform='translate(-417 -2)'/><path fill='url(%23c)' fill-rule='evenodd' d='M746 330v-3l-4-7-60-77Z' transform='translate(-417 -3)'/><path fill='%236000ff' d='m110 71-30 86v3l28 56-78 44-2-1-17-35v-3z'/><path fill='url(%23d)' fill-rule='evenodd' d='m524 71-95 144 65-57v-1z' transform='translate(-414 -1)'/><path fill='url(%23e)' fill-rule='evenodd' d='m425 223-1 3 17 35 3 1 78-44-28-56v-3Z' transform='translate(-414 -2)'/><path fill='url(%23f)' fill-rule='evenodd' d='M568 1v134l-1 2-153 207 1 5 107 103h3l116-272v-3L569 0z' transform='translate(-414)'/><path fill='url(%23g)' fill-rule='evenodd' d='m571 0-1 1v135l72 38zm-1 136 13 8z' transform='translate(-416)'/><path fill='url(%23h)' fill-rule='evenodd' d='M643 180v-1l-1-3-72-38 14 8z' transform='translate(-416 -2)'/><path fill='%23b46cf3' d='m15 214-4 6 69-63Z'/></svg>",
  link: "ambire://wc",
  appStoreId: "6444863857",
  playStoreId: "com.ambire.wallet",
  website: "https://www.ambire.com",
};

export const zerion: DeepLinkWallet = {
  id: "zerion",
  name: "Zerion",
  icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24'><path fill='%232461ed' d='M24 0H0v24h24z'/><path fill='%23fff' fill-rule='evenodd' d='M14.2 11.6 5 6.6c-.8-.6-.4-1.8.5-1.8h13.3c.8 0 1.3.8.9 1.4-1 1.5-2.2 3.4-3.3 4.8q-1 1.2-2.2.6m-4.3.5 9.6 5.3c.9.6.5 1.8-.5 1.8H5a1 1 0 0 1-.9-1.4l3.6-5.3c.5-.6 1.5-.8 2.2-.4'/></svg>",
  link: "https://wallet.zerion.io/wc",
  appStoreId: "1456732565",
  playStoreId: "io.zerion.android",
  website: "https://zerion.io",
};

/** iPhone only. */
export const family: DeepLinkWallet = {
  id: "family",
  name: "Family",
  icon: "data:image/webp;base64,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",
  link: "familywallet://wc",
  appStoreId: "1606779267",
  website: "https://family.co",
};

export const safe: DeepLinkWallet = {
  id: "safe",
  name: "Safe",
  icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24'><path fill='%23049f67' d='M24 0H0v24h24z'/><path fill='%23fff' d='M7.6 8.5q0-.8 1-.9h6.8q1 0 1-1V5a1 1 0 0 0-1-.9H8.1a1 1 0 0 0-.9 1v1.3q0 .9-1 1H5a1 1 0 0 0-.9.9V11q0 .8 1 .9h1.7q.9 0 1-1zM19.1 12h-1.8a1 1 0 0 0-1 1v2.5q0 .8-.8.9h-7a1 1 0 0 0-.9 1V19q0 .8 1 .9h7.3q.8 0 .9-1v-1.3q0-.9 1-1H19q.8 0 .9-.9V13a1 1 0 0 0-1-.9M13 10.2h-1.7a1 1 0 0 0-1 1v1.6q0 1 1 1H13q.9 0 1-1v-1.6a1 1 0 0 0-1-1'/></svg>",
  link: "safe://wc",
  desktopLink: "https://app.safe.global/wc",
  appStoreId: "6748754793",
  playStoreId: "global.safe.mobileapp",
  website: "https://app.safe.global",
};

export const uniswap: DeepLinkWallet = {
  id: "uniswap",
  name: "Uniswap Wallet",
  icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 40 40'><path fill='%23fff' d='M7.5 40A7.5 7.5 0 0 1 0 32.5v-25A7.5 7.5 0 0 1 7.5 0h25A7.5 7.5 0 0 1 40 7.5v25a7.5 7.5 0 0 1-7.5 7.5Z'/><g fill='%23f50db4'><path d='M30 7.7a5 5 0 0 1 .6-2.2l-.1.3q-.3.7-.1 1.9c.1 1 .2 1 1.2 2.1l1.3 1.4.3.4-.3-.3-1.7-1.3h-.3l-.1.8q0 1.3-.5 2.2-.3.4 0-.2l.1-1.3c0-1.8-.2-2.3-1.5-3l-1.2-.6-.6-.3 1.8.5 1 .3z'/><path d='M14 5q-.7 0-.3-.1l2 .2q2.3.5 4.5 2.9l.4.4h.6q3.7-.6 6.8.8l1.6.9.1.6q.2 1.5-.2 2.3-.3.4 0 .7.1.3.5.3.8-.1 1.3-1.9l.1-.4.2.2q1.8 2 2.1 4v.3l-.1-.2-1-1.1c-.8-.5-1.6-.7-3.6-.8q-2.7 0-4-.5c-1.7-.6-2.6-1.4-4.7-4l-2-2.5a8 8 0 0 0-4.3-2m.9 5.7a7 7 0 0 1-1.4-4.5v-.5h.3l1.3.6c.9.5 1.3 1.2 1.7 3l.3 1.2.8 1.6q.4.5-.4.4c-.8 0-2-.8-2.6-1.8m14 9.2c-4.3-1.7-5.9-3-5.9-5.6v-.7l.4.3c.9.7 1.8 1 4.5 1.4l3.3.6q4 1.4 4.6 5c.1.7 0 2-.1 2.6l-.7 1.5-.1-.2q0-1.5-1.3-2.4c-.8-.8-2-1.3-4.8-2.5m-3 .7-.2-.8-.1-.4.2.3a4 4 0 0 1 .8 2.4l-.1 1.1-1 1.4q-1 1.1-3.1 1.4l-1.7.1a13 13 0 0 0-3.9.7s.6-.5 1.2-.7q.8-.6 3.2-.8L23 25q3.1-1.1 2.8-4.3'/><path d='M27.8 24.2a5 5 0 0 1-.3-3.5v-.2l.4.2 2.2 1.2q2.4 1.3 3.4 2.5 1 1 1 2.5c.2.6.1 2 0 2.5a6 6 0 0 1-3.1 4l-.5.3.2-.5a4 4 0 0 0 .2-3.2q-.2-1-1.7-3zm-16 6.4q2.6-2 5.4-2.5H20q1.7.6 2.7 1.8a6 6 0 0 1 1 2.9l.2 1.3q.2 1.1.9 1.6 1.1.7 3 .1l.3-.1-.9.6q-.7.4-1.6.4-1.5 0-2.6-1.6l-.7-1.4c-.7-1.7-1.1-2.2-2-2.8q-1.3-.8-2.5-.2c-1 .5-1.3 1.7-.6 2.5q.5.4 1.3.6a1.3 1.3 0 0 0 1.4-1.3q0-.7-.7-1c-.6-.3-1.4 0-1.4.7q0 .3.4.5.3.1 0 0c-.6 0-.7-.8-.2-1.3.6-.6 1.9-.3 2.3.5q.3.6 0 1.4c-.3 1-1.4 1.4-2.4 1.2-.7-.2-1-.4-1.9-1.3-1.5-1.5-2-1.8-4.2-2.1h-.4Zm-7.7-28s9.8 8.2 10.8 9.4l.3.3v.5q-.1.8-.8 1.5a4 4 0 0 1-2.4 1q-.8 0-1.2.5-.3.2-.4 1.5c-.1 1.4-.3 2-1 3.3s-.7 1.8-.6 2.6q0 1.1 1.8 2.2 1.3.8 1.5 1.5.2.3.2.9 0 .9-.7 1.6-1.4 1.4-4.2 2-1 .3-.8 0l-.8-1.6q-.8-1.1-1-2-.5-1-.3-2 0-1 .4-1.7l1.4-2c1.6-2 2.2-3.1 2.4-4.8q.3-2 1-2.8.6-.6.5-.8c0-.2.3-.5-.1-1.5L7.5 7.7l2.7 4c1 1.9 1.2 1.8 1.4 2l.5.2 1.2-.4q.8-.5.3-1.1c-.3-.5-3.8-3-8.8-9zm3 24.2a1 1 0 0 0-.2-1.2q-.8-.3-1 .2l.2.2q.3.1 0 .5l.1.5q.5.4 1-.2m10-11q1 .6 1 1.5-.5 1-2.4 1.1-.8.1-1-.4-.3-.5-.1-1.1a2 2 0 0 1 1.1-1.3zm0 .9q.3-.4-.2-.7c-.6-.4-1.5 0-1.5.5q.1.4 1 .5.4 0 .7-.3'/></g></svg>",
  link: "https://uniswap.org/app/wc",
  appStoreId: "6443944476",
  playStoreId: "com.uniswap.mobile",
  website: "https://wallet.uniswap.org",
};

/** Its link follows the common pattern, but Phantom does not document one for WalletConnect. */
export const phantom: DeepLinkWallet = {
  id: "phantom",
  name: "Phantom",
  icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24'><path fill='%23ab9ff2' d='M24 0H0v24h24z'/><path fill='%23fff' d='M5.9 18.4c2 0 3.6-1.7 4.5-3l-.2.8q0 1.3 1.4 1.4c1.3 0 2.6-1.1 3.4-2.3l-.1.5q0 1 1 1c2 0 4.1-3.6 4.1-6.7 0-2.4-1.3-4.5-4.4-4.5C10 5.6 4 12.1 4 16.4c0 1.6 1 2 1.9 2m7.8-8.6q0-1 .8-1t.8 1-.8 1-.8-1m2.6 0q0-1 .9-1 .7 0 .8 1-.1 1-.8 1-.9 0-.9-1'/></svg>",
  link: "phantom://wc",
  appStoreId: "1598432977",
  playStoreId: "app.phantom",
  website: "https://phantom.com/download",
};

export const trust: DeepLinkWallet = {
  id: "trust",
  name: "Trust Wallet",
  icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24'><path fill='%230500ff' d='M24 0H0v24h24z'/><path fill='%23fff' d='M4.8 6.3 12 4v16c-5.1-2.1-7.2-6.2-7.2-8.5zm14.4 0L12 4v16c5.1-2.1 7.2-6.2 7.2-8.5z'/></svg>",
  link: "trust://wc",
  appStoreId: "1288339409",
  playStoreId: "com.wallet.crypto.trustapp",
  website: "https://trustwallet.com/download",
};

export const ledger: DeepLinkWallet = {
  id: "ledger",
  name: "Ledger Live",
  icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24'><path fill='%23000' d='M24 0H0v24h24z'/><path fill='%23fff' d='M4 15.1v4.1h6v-1H5v-3zm15.1 0v3.2H14v.9h6v-4zm-9-6.2V15H14v-.8h-3.1V8.9zM4 4.8v4h.9v-3H10v-1zm10 0v1h5v3h.9v-4z'/></svg>",
  link: "ledgerlive://wc",
  desktopLink: "ledgerlive://wc",
  appStoreId: "1361671700",
  playStoreId: "com.ledger.live",
  website: "https://www.ledger.com/ledger-live",
};

export const imToken: DeepLinkWallet = {
  id: "imToken",
  name: "imToken",
  icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24'><path fill='url(%23a)' d='M24 0H0v24h24z'/><path fill='%23fff' d='M20 6.8c.5 7-4.1 10.4-8.2 10.8-3.9.3-7.5-2-7.8-5.6-.2-3 1.6-4.2 3-4.4q2.6.2 3 2.2c0 1.2-.7 1.7-1.2 1.7q-.9 0-1-.7v-1c0-.9-.8-1-1.2-1-.5.1-1.4.7-1.3 2.1a3 3 0 0 0 3.4 2.5q3.2-.4 3.5-3.9l.1-.3V9l.2-.3.2-.1c.9-.9 4-2.8 7-2.2z'/><defs><linearGradient id='a' x1='18.4' x2='6.4' y1='9.1' y2='15.9' gradientUnits='userSpaceOnUse'><stop stop-color='%230cc5ff'/><stop offset='1' stop-color='%23007fff'/></linearGradient></defs></svg>",
  link: "imtokenv2://wc",
  appStoreId: "1384798940",
  playStoreId: "im.token.app",
  website: "https://token.im",
};

export const oneInch: DeepLinkWallet = {
  id: "oneInch",
  name: "1inch",
  icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 512 512'><path d='M0 0h512v512H0z'/><path fill='%23fff' d='M170 384h173v-37h-64V128h-38c-1 31-10 39-52 39h-19v34h64v146h-64zm191-183v-73h-37v73zm64 0v-73h-37v73z'/></svg>",
  link: "https://wallet.1inch.io/wc",
  appStoreId: "1546049391",
  playStoreId: "io.oneinch.android",
  website: "https://1inch.com/wallet",
};

export const okx: DeepLinkWallet = {
  id: "okx",
  name: "OKX Wallet",
  icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24'><path fill='%23000' d='M24 0H0v24h24z'/><path fill='%23fff' d='M4 4h5.3v5.3H4zm10.7 5.3H9.3v5.4H4V20h5.3v-5.3h5.4V20H20v-5.3h-5.3zm0 0V4H20v5.3z'/></svg>",
  link: "okxwallet://main/wc",
  appStoreId: "6743309484",
  playStoreId: "com.okx.wallet",
  website: "https://web3.okx.com",
};

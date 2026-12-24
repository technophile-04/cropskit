import type { pairingConnector } from "@cropskit/core/pairing";

/** What wallets show when they ask the user to connect. */
export type AppMetadata = {
  name: string;
  description: string;
  /** Must match the page's origin, or wallets warn about the app. */
  url: string;
  icons: string[];
};

type WagmiConfig = Parameters<ReturnType<typeof pairingConnector>>[0];

export type WalletConnectOptions = {
  /** From https://dashboard.reown.com. Add the app's domains there too. */
  projectId: string;
  /** What wallets show when they ask the user to connect. By default, the page's title and icon. */
  metadata?: AppMetadata;
};

export type WalletConnectTransportOptions = WalletConnectOptions & {
  /** The chains to ask the wallet for, with the default one first. */
  chains: WagmiConfig["chains"];
  /** The `transports` of the `wagmi` config. Without them, the provider only signs. */
  transports?: WagmiConfig["transports"];
};

import { sessionConnector, viemClientToEip1193 } from "@cropskit/core/session";
import { createHookSession } from "@cropskit/react/session";
import { useDynamicContext, useDynamicEvents } from "@dynamic-labs/sdk-react-core";
import { type ReactNode, useEffect } from "react";
import { ICON } from "./icon.ts";

export type DynamicAdapterOptions = {
  /** Shown in the picker. Defaults to `"Dynamic"`. */
  name?: string;
  /** Shown in the picker: a URL or a data URI. */
  icon?: string;
};

export type DynamicAdapter = {
  /** Put it in the `connectors` of `createConfig`. */
  connector: ReturnType<typeof sessionConnector>;
  /** Render it once, anywhere inside `DynamicContextProvider`. */
  Provider: (props: { children?: ReactNode }) => ReactNode;
};

type Client = Parameters<typeof viemClientToEip1193>[0];
type PrimaryWallet = NonNullable<ReturnType<typeof useDynamicContext>["primaryWallet"]>;
/** What `@dynamic-labs/ethereum` adds to a wallet. Its own type is not worth another dependency. */
type EthereumWallet = PrimaryWallet & { getWalletClient(): Promise<Client> };

const isEthereum = (wallet: PrimaryWallet | null): wallet is EthereumWallet =>
  wallet?.chain === "EVM";

const NO_WALLET =
  "This Dynamic user has no Ethereum wallet. Enable embedded wallets for Ethereum in the Dynamic dashboard, and add `EthereumWalletConnectors` to `walletConnectors`.";
/** How long a wallet may take to show up once Dynamic has closed its window. */
const GRACE_MS = 5_000;

/** Uses Dynamic as a wallet. Call it once, outside of any component. */
export function dynamicAdapter({
  name = "Dynamic",
  icon = ICON,
}: DynamicAdapterOptions = {}): DynamicAdapter {
  const session = createHookSession<{ wallet: EthereumWallet; network: unknown }>({
    id: "dynamic",
    // Has the chain in it, because a `viem` client stays on the one it was made for.
    keyOf: ({ wallet, network }) => `${wallet.address} ${String(network)}`,
    toProvider: async (current) =>
      viemClientToEip1193(await current().wallet.getWalletClient(), {
        async onSwitchChain(chainId) {
          const { wallet } = current();
          await wallet.switchNetwork(chainId);
          // An embedded wallet moves to some other chain when it does not support this one.
          if (Number(await wallet.getNetwork()) !== chainId)
            throw new Error(`Enable chain ${chainId} in the Dynamic dashboard.`);
          return wallet.getWalletClient();
        },
      }),
  });
  let closing: ReturnType<typeof setTimeout> | undefined;

  function Provider({ children }: { children?: ReactNode }): ReactNode {
    const {
      sdkHasLoaded,
      loadingNetwork,
      network,
      primaryWallet,
      user,
      authMode,
      setShowAuthFlow,
      handleLogOut,
    } = useDynamicContext();
    useDynamicEvents("authFlowCancelled", () => session.refuse());
    useDynamicEvents("authFlowClose", () => {
      closing = setTimeout(() => session.refuse(new Error(NO_WALLET)), GRACE_MS);
    });

    useEffect(() => {
      // Dynamic connects a wallet first, and only then has the user sign in with it.
      const isLoggedIn = user !== undefined || authMode === "connect-only";
      const wallet = isLoggedIn && isEthereum(primaryWallet) ? primaryWallet : null;
      const isLoading = !sdkHasLoaded || (wallet !== null && loadingNetwork);
      session.set({
        wallet: isLoading ? undefined : wallet && { wallet, network },
        logout: handleLogOut,
        login() {
          clearTimeout(closing);
          // Dynamic has nothing to offer a user who is logged in.
          if (user) throw new Error(NO_WALLET);
          setShowAuthFlow(true);
        },
      });
    }, [
      sdkHasLoaded,
      loadingNetwork,
      network,
      primaryWallet,
      user,
      authMode,
      setShowAuthFlow,
      handleLogOut,
    ]);

    return children;
  }

  const meta = { presents: "external", group: "social" } as const;
  return { connector: sessionConnector({ id: "dynamic", name, icon, session, meta }), Provider };
}

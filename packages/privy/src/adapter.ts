import { sessionConnector } from "@cropskit/core/session";
import { createHookSession } from "@cropskit/react/session";
import {
  type ConnectedWallet,
  useConnectWallet,
  useLogin,
  usePrivy,
  useWallets,
} from "@privy-io/react-auth";
import { type ReactNode, useEffect } from "react";
import { ICON } from "./icon.ts";

export type PrivyAdapterOptions = {
  /** Shown in the picker. Defaults to `"Privy"`. */
  name?: string;
  /** Shown in the picker: a URL or a data URI. */
  icon?: string;
};

export type PrivyAdapter = {
  /** Put it in the `connectors` of `createConfig`. */
  connector: ReturnType<typeof sessionConnector>;
  /** Render it once, anywhere inside `PrivyProvider`. */
  Provider: (props: { children?: ReactNode }) => ReactNode;
};

type User = ReturnType<typeof usePrivy>["user"];

const NO_WALLET =
  'This Privy user has no Ethereum wallet. Set `embeddedWallets.ethereum.createOnLogin` to `"users-without-wallets"` in the config of `PrivyProvider`.';

const NOT_LINKED =
  "This wallet is not linked to the Privy user. Connect again with the wallet that they signed up with, or link this one with Privy's `linkWallet` first.";

const ethereumAccounts = (user: User) =>
  (user?.linkedAccounts ?? []).flatMap((account) =>
    account.type === "wallet" && account.chainType === "ethereum" ? account : [],
  );

/** Uses Privy as a wallet. Call it once, outside of any component. */
export function privyAdapter({
  name = "Privy",
  icon = ICON,
}: PrivyAdapterOptions = {}): PrivyAdapter {
  const session = createHookSession<ConnectedWallet>({
    id: "privy",
    // Has the chain in it, because an embedded wallet's provider stays on the one it was made for.
    keyOf: ({ address, chainId }) => `${address} ${chainId}`,
    async toProvider(wallet) {
      const provider = await wallet().getEthereumProvider();
      if (wallet().walletClientType !== "privy") return provider;
      return {
        on: provider.on.bind(provider),
        removeListener: provider.removeListener.bind(provider),
        async request(request) {
          const result = await provider.request(request);
          // Privy's own hooks take the chain from its React state, which the provider leaves alone.
          if (request.method === "wallet_switchEthereumChain")
            await wallet().switchChain(request.params[0].chainId);
          return result;
        },
      };
    },
  });
  const onError = (code: string): void =>
    session.refuse(
      code === "exited_auth_flow" ? undefined : new Error(`Privy could not log in: ${code}`),
    );

  function Provider({ children }: { children?: ReactNode }): ReactNode {
    const { ready, authenticated, user, logout } = usePrivy();
    const { ready: hasWallets, wallets } = useWallets();
    const { connectWallet } = useConnectWallet({
      onError,
      // A linked wallet shows up in `wallets`, which completes the login. Another one never would.
      onSuccess({ wallet: { address } }) {
        const isLinked = ethereumAccounts(user).some(
          (account) => account.address.toLowerCase() === address.toLowerCase(),
        );
        if (!isLinked) session.refuse(new Error(NOT_LINKED));
      },
    });
    const { login } = useLogin({
      onError,
      onComplete: (result) => {
        if (ethereumAccounts(result.user).length === 0) session.refuse(new Error(NO_WALLET));
      },
    });

    useEffect(() => {
      const accounts = ethereumAccounts(user);
      // Privy also lists browser wallets that the user never linked.
      const wallet = authenticated ? wallets.find(({ linked }) => linked) : undefined;
      const isEmbedded = accounts.some(({ walletClientType }) => walletClientType === "privy");
      const isLoading = !ready || (authenticated && !wallet && (!hasWallets || isEmbedded));
      session.set({
        wallet: isLoading ? undefined : (wallet ?? null),
        logout,
        login() {
          // Privy ignores `login` when there is a user, even one whose wallet is missing.
          if (!authenticated) login();
          else if (accounts.length > 0) connectWallet();
          else throw new Error(NO_WALLET);
        },
      });
    }, [ready, authenticated, user, logout, hasWallets, wallets, login, connectWallet]);

    return children;
  }

  const meta = { presents: "external", group: "social" } as const;
  return { connector: sessionConnector({ id: "privy", name, icon, session, meta }), Provider };
}

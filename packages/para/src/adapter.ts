import { sessionConnector, viemClientToEip1193 } from "@cropskit/core/session";
import { createHookSession } from "@cropskit/react/session";
import {
  useAccount,
  useClient,
  useLogout,
  useModal,
  useParaStatus,
  useWallet,
} from "@getpara/react-sdk";
import { getViemClient } from "@getpara/react-sdk/evm/actions";
import { type ReactNode, useEffect, useRef } from "react";
import { ICON } from "./icon.ts";

export type ParaAdapterOptions = {
  /** Shown in the picker. Defaults to `"Para"`. */
  name?: string;
  /** Shown in the picker: a URL or a data URI. */
  icon?: string;
};

export type ParaAdapter = {
  /** Put it in the `connectors` of `createConfig`. */
  connector: ReturnType<typeof sessionConnector>;
  /** Render it once, anywhere inside `ParaProvider`. */
  Provider: (props: { children?: ReactNode }) => ReactNode;
};

type Para = Parameters<typeof getViemClient>[0]["para"];
type Client = Parameters<typeof viemClientToEip1193>[0];
type WalletClientConfig = Parameters<typeof getViemClient>[0]["walletClientConfig"];
type WagmiConfig = Parameters<ReturnType<typeof sessionConnector>>[0];
type Wallet = { para: Para; address: `0x${string}` };

const NO_WALLET =
  "This Para user has no embedded Ethereum wallet. Turn on EVM wallets for your API key in the Para developer portal, and offer browser wallets through `wagmi` instead of `externalWalletConfig`.";
/** How long a wallet may take to show up once Para has closed its window. */
const GRACE_MS = 5_000;

/** A `viem` client that signs with the user's Para wallet and reads through the app's transports. */
async function openClient(
  { para, address }: Wallet,
  app: WagmiConfig | undefined,
  chainId: number | undefined,
): Promise<Client> {
  const chain = app?.chains.find(({ id }) => id === (chainId ?? app.chains[0].id));
  const transport = chain && app?.transports?.[chain.id];
  if (!chain || !transport)
    throw new Error("Para needs the chain in `chains` and `transports` of the `wagmi` config.");
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the same types, from the copy of viem that Para brings.
  const walletClientConfig = { chain, transport } as unknown as WalletClientConfig;
  const client = await getViemClient({ para, address, walletClientConfig });
  if (!client) throw new Error(NO_WALLET);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- as above, on the way back.
  return client;
}

/** Uses Para as a wallet. Call it once, outside of any component. */
export function paraAdapter({ name = "Para", icon = ICON }: ParaAdapterOptions = {}): ParaAdapter {
  let app: WagmiConfig | undefined;
  let closing: ReturnType<typeof setTimeout> | undefined;
  /** Counts logins, so that what one of them waits for cannot end the next. */
  let latest = 0;
  const session = createHookSession<Wallet>({
    id: "para",
    keyOf: ({ address }) => address,
    toProvider: async (wallet) =>
      viemClientToEip1193(await openClient(wallet(), app, undefined), {
        onSwitchChain: (chainId) => openClient(wallet(), app, chainId),
      }),
  });

  /** Whatever an earlier login still waits for no longer counts. */
  function startLogin(): void {
    latest += 1;
    clearTimeout(closing);
  }

  /** Para closes its window the same way for a user who is done and one who gave up. */
  async function onClosed(para: Para): Promise<void> {
    const login = latest;
    try {
      const isLoggedIn = await para.isFullyLoggedIn();
      if (login !== latest) return;
      if (isLoggedIn) closing = setTimeout(() => session.refuse(new Error(NO_WALLET)), GRACE_MS);
      else session.refuse();
    } catch (error) {
      if (login === latest) session.refuse(error);
    }
  }

  function Provider({ children }: { children?: ReactNode }): ReactNode {
    const para = useClient();
    const { isReady, error } = useParaStatus();
    const { isLoading, isConnected, embedded } = useAccount();
    const { data: selected } = useWallet();
    const { isOpen, openModal } = useModal();
    const { logoutAsync } = useLogout();

    const wallets = [selected, ...(embedded.wallets ?? [])];
    const wallet = wallets.find((each) => each?.type === "EVM" && !each.isExternal);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the address of an EVM wallet, which Para types as a string.
    const address = (isConnected ? wallet?.address : undefined) as Wallet["address"] | undefined;

    useEffect(() => {
      const isSettled = para !== undefined && isReady && !isLoading;
      session.set({
        wallet: isSettled ? (address ? { para, address } : null) : undefined,
        logout: () => logoutAsync(),
        login() {
          startLogin();
          if (isConnected) throw new Error(NO_WALLET);
          openModal();
        },
      });
    }, [para, isReady, isLoading, isConnected, address, openModal, logoutAsync]);

    useEffect(() => {
      if (error) session.refuse(error);
    }, [error]);

    const wasOpen = useRef(false);
    useEffect(() => {
      if (wasOpen.current && !isOpen && para) void onClosed(para);
      wasOpen.current = isOpen;
    }, [isOpen, para]);

    return children;
  }

  const meta = { presents: "external", group: "social" } as const;
  const connectorFn = sessionConnector({ id: "para", name, icon, session, meta });
  return {
    connector(config) {
      app = config;
      return connectorFn(config);
    },
    Provider,
  };
}

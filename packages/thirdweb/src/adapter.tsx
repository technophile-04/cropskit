import { sessionConnector } from "@cropskit/core/session";
import { createHookSession, type VendorProvider } from "@cropskit/react/session";
import { type ReactNode, useEffect } from "react";
import {
  AutoConnect,
  useActiveAccount,
  useActiveWallet,
  useActiveWalletConnectionStatus,
  useConnectModal,
  type UseConnectModalOptions,
  useDisconnect,
} from "thirdweb/react";
import { EIP1193, type Wallet } from "thirdweb/wallets";
import { ICON } from "./icon.ts";

export type ThirdwebAdapterOptions = {
  /** What `createThirdwebClient` returns. */
  client: { readonly clientId: string };
  /**
   * What `useConnectModal` takes besides `client`, such as `wallets` and `accountAbstraction`. To have
   * it checked, add `satisfies Omit<UseConnectModalOptions, "client">`.
   */
  connect?: object;
  /** Shown in the picker. Defaults to `"thirdweb"`. */
  name?: string;
  /** Shown in the picker: a URL or a data URI. */
  icon?: string;
};

export type ThirdwebAdapter = {
  /** Put it in the `connectors` of `createConfig`. */
  connector: ReturnType<typeof sessionConnector>;
  /** Render it once, anywhere inside `ThirdwebProvider`. */
  Provider: (props: { children?: ReactNode }) => ReactNode;
};

type Client = UseConnectModalOptions["client"];

const AMOUNTS = ["value", "gas", "gasPrice", "maxFeePerGas", "maxPriorityFeePerGas"];

/** thirdweb passes a transaction on as it is, and expects numbers where JSON-RPC has hex. */
function fromRpc(tx: Record<string, unknown>): Record<string, unknown> {
  const entries = Object.entries(tx).map(([key, value]) => {
    if (typeof value !== "string") return [key, value];
    if (key === "nonce") return [key, Number(value)];
    return [key, AMOUNTS.includes(key) ? BigInt(value) : value];
  });
  return { ...Object.fromEntries(entries), data: tx["data"] ?? tx["input"] };
}

function openProvider(wallet: Wallet, client: Client): VendorProvider {
  const stops = new Map<unknown, () => void>();

  function currentChain() {
    const chain = wallet.getChain();
    if (!chain) throw new Error("The thirdweb wallet is not connected.");
    return chain;
  }

  return {
    async request(request) {
      const chain = currentChain();
      // thirdweb would ask an RPC node, and only for the chain that the provider was made for.
      if (request.method === "eth_chainId") return `0x${chain.id.toString(16)}`;
      const params =
        request.method === "eth_sendTransaction" ? [fromRpc(request.params[0])] : request.params;
      return EIP1193.toProvider({ wallet, client, chain }).request({
        method: request.method,
        params,
      });
    },
    on(event, listener) {
      // thirdweb reports the whole chain where EIP-1193 has its id.
      const stop =
        event === "chainChanged"
          ? wallet.subscribe("chainChanged", ({ id }) => listener(`0x${id.toString(16)}`))
          : subscribe(wallet, event, listener);
      stops.set(listener, stop);
    },
    removeListener(_, listener) {
      stops.get(listener)?.();
      stops.delete(listener);
    },
  };
}

function subscribe(
  wallet: Wallet,
  event: string,
  listener: (payload: unknown) => void,
): () => void {
  if (event === "accountsChanged") return wallet.subscribe("accountsChanged", listener);
  if (event === "disconnect") return wallet.subscribe("disconnect", listener);
  return () => {};
}

/** Uses thirdweb as a wallet. Call it once, outside of any component. */
export function thirdwebAdapter({
  client,
  connect: connectOptions = {},
  name = "thirdweb",
  icon = ICON,
}: ThirdwebAdapterOptions): ThirdwebAdapter {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the public type leaves out thirdweb's, so that it does not end up in the declarations.
  const options = { ...connectOptions, client } as UseConnectModalOptions;
  const session = createHookSession<{ wallet: Wallet; address: string }>({
    id: "thirdweb",
    keyOf: ({ wallet, address }) => `${wallet.id} ${address}`,
    toProvider: (current) => openProvider(current().wallet, options.client),
  });

  function Provider({ children }: { children?: ReactNode }): ReactNode {
    const status = useActiveWalletConnectionStatus();
    const wallet = useActiveWallet();
    const address = useActiveAccount()?.address;
    const { connect } = useConnectModal();
    const { disconnect } = useDisconnect();

    useEffect(() => {
      const isLoading = status === "unknown" || status === "connecting";
      const active = wallet && address !== undefined ? { wallet, address } : null;
      session.set({
        wallet: isLoading ? undefined : active,
        login: () =>
          connect(options).catch((error: unknown) => {
            // Closing the window rejects without a reason.
            throw error ?? new DOMException("The user closed the login.", "AbortError");
          }),
        logout() {
          if (wallet) disconnect(wallet);
        },
      });
    }, [status, wallet, address, connect, disconnect]);

    const { wallets, accountAbstraction, appMetadata } = options;
    return (
      <>
        <AutoConnect
          client={options.client}
          {...(wallets && { wallets })}
          {...(accountAbstraction && { accountAbstraction })}
          {...(appMetadata && { appMetadata })}
        />
        {children}
      </>
    );
  }

  const meta = { presents: "external", group: "social" } as const;
  return { connector: sessionConnector({ id: "thirdweb", name, icon, session, meta }), Provider };
}

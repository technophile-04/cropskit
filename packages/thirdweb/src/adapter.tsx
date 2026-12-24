import { sessionConnector } from "@cropskit/core/session";
import { createHookSession, type VendorProvider } from "@cropskit/react/session";
import { type ReactNode, useEffect, useState } from "react";
import {
  AutoConnect,
  useActiveAccount,
  useActiveWallet,
  useActiveWalletConnectionStatus,
  useConnectModal,
  type UseConnectModalOptions,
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
type AppConfig = Parameters<ReturnType<typeof sessionConnector>>[0];

const ID = "thirdweb";
/** What only a wallet can answer. thirdweb sends whatever it does not know to an RPC node. */
const WALLET_ONLY = /^(wallet_|personal_|eth_sign)/;
const SUPPORTED = [
  "personal_sign",
  "eth_signTypedData_v4",
  "wallet_switchEthereumChain",
  "wallet_addEthereumChain",
  "wallet_getCapabilities",
  "wallet_sendCalls",
  "wallet_getCallsStatus",
];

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
      if (WALLET_ONLY.test(request.method) && !SUPPORTED.includes(request.method))
        throw Object.assign(new Error(`thirdweb does not support ${request.method}.`), {
          code: 4200,
        });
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
  let app: AppConfig | undefined;
  const session = createHookSession<{ wallet: Wallet; address: string }>({
    id: ID,
    keyOf: ({ wallet, address }) => `${wallet.id} ${address}`,
    toProvider: (current) => openProvider(current().wallet, options.client),
  });

  function Provider({ children }: { children?: ReactNode }): ReactNode {
    const status = useActiveWalletConnectionStatus();
    const wallet = useActiveWallet();
    const address = useActiveAccount()?.address;
    const { connect } = useConnectModal();
    /** Whether the user was here with thirdweb last, or `undefined` until we know. */
    const [isBack, setIsBack] = useState<boolean>();

    useEffect(() => {
      // Restoring contacts thirdweb, so it is not for visitors who use another wallet or none.
      const isReturning = session.isReturning();
      Promise.resolve(app?.storage?.getItem("recentConnectorId")).then(
        (recent) => setIsBack(isReturning || recent === ID),
        () => setIsBack(isReturning),
      );
    }, []);

    useEffect(() => {
      const isLoading = status === "connecting" || (status === "unknown" && isBack !== false);
      const active = wallet && address !== undefined ? { wallet, address } : null;
      session.set({
        wallet: isLoading ? undefined : active,
        login: () =>
          connect(options).catch((error: unknown) => {
            // Closing the window rejects without a reason.
            throw error ?? new DOMException("The user closed the login.", "AbortError");
          }),
        // Not `useDisconnect`, which forgets the wallet before it knows whether the logout worked.
        logout: () => wallet?.disconnect(),
      });
    }, [status, wallet, address, connect, isBack]);

    const { wallets, accountAbstraction, appMetadata } = options;
    return (
      <>
        {isBack && (
          <AutoConnect
            client={options.client}
            {...(wallets && { wallets })}
            {...(accountAbstraction && { accountAbstraction })}
            {...(appMetadata && { appMetadata })}
          />
        )}
        {children}
      </>
    );
  }

  const meta = { presents: "external", group: "social" } as const;
  const connectorFn = sessionConnector({ id: ID, name, icon, session, meta });
  return {
    connector(config) {
      app = config;
      return connectorFn(config);
    },
    Provider,
  };
}

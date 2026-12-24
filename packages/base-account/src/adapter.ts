import { sessionConnector } from "@cropskit/core/session";
import type { ConnectCapabilities } from "./experimental.ts";
import { ICON } from "./icon.ts";

export type BaseAccountWalletOptions = {
  /** Shown in Base Account's window. */
  appName?: string;
  /** Shown in Base Account's window. */
  appLogoUrl?: string;
  /** Passed on to Base Account's SDK, except that its telemetry is always off. */
  preference?: { telemetry?: false; walletUrl?: string; [preference: string]: unknown };
  /** Which paymaster sponsors transactions, by chain id. */
  paymasterUrls?: Record<number, string>;
  /** Base Account's `SubAccountOptions`. */
  subAccounts?: object;
};

type ConnectorFn = ReturnType<typeof sessionConnector>;
type AppConfig = Parameters<ConnectorFn>[0];
type Connector = ReturnType<ConnectorFn>;
type Provider = Awaited<ReturnType<Parameters<typeof sessionConnector>[0]["session"]["login"]>>;
type ConnectOptions = Parameters<Connector["connect"]>[0] & { capabilities?: ConnectCapabilities };
type Granted = { accounts: readonly { address: string; capabilities?: Record<string, unknown> }[] };
type Sdk = ReturnType<(typeof import("@base-org/account"))["createBaseAccountSDK"]>;

/** Set for as long as there may be a session, so that other visitors never load the SDK. */
const CONNECTED = "baseAccount.connected";

/** Uses Base Account, the passkey wallet from Base. */
export function baseAccountWallet(options: BaseAccountWalletOptions = {}): ConnectorFn {
  return (config) => createBaseAccount(config, options);
}

function createBaseAccount(config: AppConfig, options: BaseAccountWalletOptions): Connector {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `wagmi` types only its own keys.
  const storage = config.storage as {
    getItem(key: string): unknown;
    setItem(key: string, value: string): unknown;
    removeItem(key: string): unknown;
  } | null;
  let opening: Promise<ReturnType<Sdk["getProvider"]>> | undefined;

  /** Loads the SDK, which reaches the network as soon as it is created. */
  function open() {
    if (!opening) {
      opening = import("@base-org/account").then(({ createBaseAccountSDK }) =>
        createBaseAccountSDK({
          ...options,
          appChainIds: config.chains.map(({ id }) => id),
          preference: { ...options.preference, telemetry: false },
        }).getProvider(),
      );
      opening.catch(() => {
        opening = undefined;
      });
    }
    return opening;
  }

  /** Opens the window. Resolves to what the user granted there. */
  async function ask(
    first: number = config.chains[0].id,
    capabilities: ConnectCapabilities = {},
  ): Promise<{ provider: Provider; granted: Granted["accounts"] }> {
    const provider = await open();
    const others = config.chains.map(({ id }) => id).filter((id) => id !== first);
    const chainIds = [first, ...others].map((id) => `0x${id.toString(16)}`);
    const params = [{ version: "1", capabilities, chainIds }];
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the result of ERC-7846, which the SDK leaves unknown.
    const { accounts } = (await provider.request({ method: "wallet_connect", params })) as Granted;
    await storage?.setItem(CONNECTED, "1");
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- an EIP-1193 provider, typed loosely.
    return { provider: provider as unknown as Provider, granted: accounts };
  }

  const connector = sessionConnector({
    id: "baseAccount",
    name: "Base Account",
    icon: ICON,
    session: {
      async restore() {
        if (!(await storage?.getItem(CONNECTED))) return null;
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- as above.
        return (await open()) as unknown as Provider;
      },
      login: async (wanted) => (await ask(wanted?.chainId)).provider,
      async logout() {
        if (!opening && !(await storage?.getItem(CONNECTED))) return;
        await storage?.removeItem(CONNECTED);
        await (await open()).disconnect();
      },
      subscribe: () => () => {},
    },
  })(config);

  const connect = connector.connect.bind(connector);
  async function connectWith({ capabilities, ...rest }: ConnectOptions = {}) {
    // Of this attempt alone: another one can be open at the same time, with a nonce of its own.
    let granted: Granted["accounts"] = [];
    async function login(): Promise<Provider> {
      const answer = await ask(rest.chainId, capabilities);
      ({ granted } = answer);
      return answer.provider;
    }
    const { accounts, chainId } = await connect({
      ...rest,
      withCapabilities: false,
      ...(capabilities && { login }),
    });
    if (!rest.withCapabilities) return { accounts, chainId };
    const capabilitiesOf = (address: string) =>
      granted.find((account) => account.address.toLowerCase() === address.toLowerCase())
        ?.capabilities ?? {};
    return {
      accounts: accounts.map((address) => ({ address, capabilities: capabilitiesOf(address) })),
      chainId,
    };
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- wagmi's own connectors cast here: the type depends on `withCapabilities`.
  return Object.assign(connector, { connect: connectWith as unknown as Connector["connect"] });
}

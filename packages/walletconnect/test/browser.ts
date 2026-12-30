// First, because the SDK keeps the `WebSocket` it finds when it loads.
export { relay } from "./relay.ts";
import {
  type CreateConnectorFn,
  connect,
  type Connector,
  createConfig,
  createStorage,
} from "@wagmi/core";
import { normalizeError } from "@cropskit/core";
import { UniversalProvider } from "@walletconnect/universal-provider";
import { createClient, http } from "viem";
import { base, mainnet } from "viem/chains";
import { vi } from "vite-plus/test";

// The SDK keeps one core per page, and here many pages share one process.
process.env["DISABLE_GLOBAL_CORE"] = "true";

type InitOptions = Parameters<typeof UniversalProvider.init>[0];
export type Sdk = Awaited<ReturnType<typeof UniversalProvider.init>>;
type SdkStorage = NonNullable<InitOptions["storage"]>;

export const ALICE = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
export const BOB = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";

const init = UniversalProvider.init.bind(UniversalProvider);
/** Records how the package starts the SDK, and gives each browser its own storage. */
export const sdkInit = vi.spyOn(UniversalProvider, "init");

/** What the SDK keeps in IndexedDB. */
function sdkStorage(): SdkStorage {
  const items = new Map<string, string>();
  // oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment -- the SDK declares its storage as an abstract class, and only calls these.
  return {
    getKeys: async () => [...items.keys()],
    async getEntries<T>() {
      return [...items].map(([key, value]): [string, T] => [key, JSON.parse(value)]);
    },
    async getItem<T>(key: string): Promise<T | undefined> {
      const value = items.get(key);
      return value === undefined ? undefined : JSON.parse(value);
    },
    setItem: async (key, value) => void items.set(key, JSON.stringify(value)),
    removeItem: async (key) => void items.delete(key),
  };
}

let count = 0;
/** A string that no other test uses. */
export const unique = (prefix: string): string => `${prefix}-${(count += 1)}`;

type SessionNamespaces = Parameters<Sdk["client"]["approve"]>[0]["namespaces"];
export type SentRequest = { method: string; params: unknown; chainId: string };

const grant = (accountsOn: (chainId: number) => string[], chains: number[]) => ({
  chains: chains.map((id) => `eip155:${id}`),
  accounts: chains.flatMap((id) => accountsOn(id).map((address) => `eip155:${id}:${address}`)),
});

/** A phone with a real WalletConnect client in it. `answer` is what its user does with a request. */
export function createPhone(answer: "approve" | "decline" | "ignore" = "approve") {
  const requests: SentRequest[] = [];
  const topics: string[] = [];
  const phone = {
    answer,
    /** Smart accounts can have another address on each chain. */
    accountsOn: (_chainId: number): string[] => [ALICE],
    /** Chain ids to approve, or everything the app asks for. */
    chains: undefined as number[] | undefined,
    methods: undefined as string[] | undefined,
    /** Permissions as the wallet writes them into the session, in place of one `eip155` entry. */
    namespaces: undefined as SessionNamespaces | undefined,
    /** Approves only once this settles, as a user who takes a while. Read when the prompt opens. */
    thinking: undefined as Promise<void> | undefined,
    /** How many times the wallet showed a login prompt. */
    prompts: 0,
    requests,
    respond: (): unknown => "0xsigned",
    async scan(uri: string): Promise<void> {
      await (await client()).pair({ uri });
    },
    topic(): string {
      const topic = topics.at(-1);
      if (topic === undefined) throw new Error("The phone has no session.");
      return topic;
    },
    /** How many logins its user approved. */
    approvals: () => topics.length,
    sessions: async () => (await client()).session.getAll().length,
    async endSession(): Promise<void> {
      const reason = { code: 6000, message: "User disconnected." };
      await (await client()).disconnect({ topic: phone.topic(), reason });
    },
    async emit(name: "accountsChanged" | "chainChanged", data: unknown, chainId = 1) {
      await (
        await client()
      ).emit({ topic: phone.topic(), chainId: `eip155:${chainId}`, event: { name, data } });
    },
    async update(accounts: string[], chains: number[]): Promise<void> {
      const { namespaces } = (await client()).session.get(phone.topic());
      const eip155 = { ...namespaces["eip155"], ...grant(() => accounts, chains) };
      const { methods = [], events = [] } = eip155;
      await (
        await client()
      ).update({ topic: phone.topic(), namespaces: { eip155: { ...eip155, methods, events } } });
    },
  };
  let started: Promise<Sdk["client"]> | undefined;
  const client = (): Promise<Sdk["client"]> => (started ??= start());
  async function start(): Promise<Sdk["client"]> {
    const sdk = await init({
      projectId: "phone",
      customStoragePrefix: unique("phone"),
      storage: sdkStorage(),
      telemetryEnabled: false,
    });
    sdk.client.on("session_proposal", (proposal) => {
      phone.prompts += 1;
      // The app can call the pairing off while the user is still deciding.
      answerProposal(proposal).catch(() => undefined);
    });
    const answerProposal = async ({
      id,
      params,
    }: Parameters<Parameters<typeof sdk.client.on<"session_proposal">>[1]>[0]) => {
      if (phone.answer === "ignore") return;
      await phone.thinking;
      if (phone.answer === "decline") {
        await sdk.client.reject({ id, reason: { code: 5000, message: "User rejected." } });
        return;
      }
      const asked = params.optionalNamespaces["eip155"];
      const wanted = asked?.chains?.map((chain) => Number(chain.split(":")[1])) ?? [];
      const { topic } = await sdk.client.approve({
        id,
        namespaces: phone.namespaces ?? {
          eip155: {
            methods: phone.methods ?? asked?.methods ?? [],
            events: asked?.events ?? [],
            ...grant(phone.accountsOn, phone.chains ?? wanted),
          },
        },
      });
      topics.push(topic);
    };
    sdk.client.on("session_request", async ({ id, topic, params: { chainId, request } }) => {
      const sent = { method: request.method, params: request.params, chainId };
      requests.push(sent);
      const body = { id, jsonrpc: "2.0" as const };
      try {
        await sdk.client.respond({ topic, response: { ...body, result: phone.respond() } });
      } catch (error) {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- tests throw what a wallet would send.
        await sdk.client.respond({ topic, response: { ...body, error: error as never } });
      }
    });
    return sdk.client;
  }
  return phone;
}

/** One browser profile next to a phone. Each `load` is a page load of an app. */
export function createBrowser(phone = createPhone()) {
  const items = new Map<string, string>();
  const storage = sdkStorage();
  const sdks: Promise<Sdk>[] = [];

  /** Scans every pairing URI with the phone, as a user at the screen would. */
  function watched(connector: CreateConnectorFn, uris: string[] = []): CreateConnectorFn {
    return (config) => {
      config.emitter.on("message", ({ type, data }) => {
        if (type !== "display_uri" || typeof data !== "string") return;
        uris.push(data);
        void phone.scan(data);
      });
      return connector(config);
    };
  }

  return {
    phone,
    storage,
    watched,
    /** The SDK instances this browser started. */
    sdks,
    /** Gives the pages of this browser their storage. Call it before the first login. */
    use(before: () => Promise<void> = async () => {}): void {
      sdkInit.mockImplementation((options) => {
        const sdk = before().then(() => init({ ...options, storage }));
        sdks.push(sdk);
        return sdk;
      });
    },
    load(
      connectorFn: CreateConnectorFn,
      onRpc: (method: string) => unknown = () => "0x0",
      /** Which of its two ways to name a node the app uses. */
      via: "transports" | "client" = "transports",
    ) {
      const uris: string[] = [];
      const fetchFn: typeof fetch = async (_, request) => {
        const { id, method } = JSON.parse(await new Response(request?.body).text());
        return Response.json({ id, jsonrpc: "2.0", result: onRpc(method) });
      };
      const nodeOf = (chainId: number) => http(`https://rpc.example/${chainId}`, { fetchFn });
      const config = createConfig({
        chains: [mainnet, base],
        ...(via === "client"
          ? { client: ({ chain }) => createClient({ chain, transport: nodeOf(chain.id) }) }
          : { transports: { [mainnet.id]: nodeOf(mainnet.id), [base.id]: nodeOf(base.id) } }),
        connectors: [watched(connectorFn, uris)],
        storage: createStorage({
          storage: {
            getItem: (key) => items.get(key),
            setItem: (key, value) => void items.set(key, value),
            removeItem: (key) => void items.delete(key),
          },
        }),
      });
      const [connector]: readonly Connector[] = config.connectors;
      if (!connector) throw new Error("The app has no connector.");
      return { config, connector, uris, login: () => connect(config, { connector }) };
    },
  };
}

export const codeOf = (attempt: Promise<unknown>): Promise<string> =>
  attempt.then(
    () => "no error",
    (error: unknown) => normalizeError(error).code,
  );

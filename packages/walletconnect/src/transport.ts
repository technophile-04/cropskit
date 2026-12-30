import { CropsKitError } from "@cropskit/core";
import type { PairingTransport } from "@cropskit/core/pairing";
import { type Client, getClient } from "./client.ts";
import { explain, within } from "./errors.ts";
import type { WalletConnectTransportOptions } from "./options.ts";
import {
  EVENTS,
  METHODS,
  openSession,
  permissionsOf,
  type Provider,
  type ReadFromNode,
  refusal,
} from "./provider.ts";

/** The SDK keeps trying to reach the relay without ever saying so. */
const RELAY_TIMEOUT_MS = 20_000;
/** Longer than an approval takes to arrive after the user gives it. */
const IN_FLIGHT_MS = 3_000;
const ENDED = { code: 6000, message: "User disconnected." };

/** Rejects with the first thing the relay refuses, such as a domain that is not allowed. */
function relayRefusal(client: Client, signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    const { relayer } = client.core;
    const stop = (): void => relayer.off("relayer_error", refuse);
    function refuse(error: Error): void {
      stop();
      reject(error);
    }
    relayer.on("relayer_error", refuse);
    signal.addEventListener("abort", stop);
  });
}

/** Makes a pairing code useless, and ends the session if the wallet has approved it already. */
async function callOff(client: Client, proposal: ReturnType<Client["connect"]>): Promise<void> {
  const { uri = "", approval } = await proposal;
  // Once the code is gone we cannot hear an approval that is on its way, and the wallet would go on
  // listing a session that this app never had.
  await Promise.race([
    approval().then(({ topic }) => client.disconnect({ topic, reason: ENDED })),
    new Promise((resolve) => setTimeout(resolve, IN_FLIGHT_MS)),
  ]);
  const topic = /^wc:([^@]+)/.exec(uri)?.[1];
  if (topic) await client.core.pairing.disconnect({ topic });
}

/** Ends every session but one, on both sides. */
const endSessions = (client: Client, keep?: string): Promise<unknown> =>
  Promise.all(
    client.session
      .getAll()
      .filter(({ topic }) => topic !== keep)
      .map(({ topic }) => client.disconnect({ topic, reason: ENDED })),
  );

/**
 * Pairs with mobile wallets over WalletConnect. Creating it does nothing: the SDK is downloaded when
 * the user connects, or when there is a session to restore.
 */
export function walletConnectTransport({
  transports,
  ...options
}: WalletConnectTransportOptions): PairingTransport {
  return createTransport({ ...options, transportOf: (chainId) => transports?.[chainId] });
}

export type TransportOf = (
  chainId: number,
) => NonNullable<WalletConnectTransportOptions["transports"]>[number] | undefined;

type TransportOptions = Omit<WalletConnectTransportOptions, "transports"> & {
  /** Asked on every read, because an app can come up with its transports late. */
  transportOf: TransportOf;
};

export function createTransport({
  projectId,
  metadata,
  chains,
  transportOf,
}: TransportOptions): PairingTransport {
  let current: { close: () => void } | undefined;

  const readFromNode: ReadFromNode = async (chainId, request) => {
    const chain = chains.find(({ id }) => id === chainId);
    if (!chain) throw new CropsKitError("E_UNSUPPORTED_CHAIN");
    const transport = transportOf(chainId);
    if (!transport)
      throw refusal(
        4200,
        `There is no way to read from chain ${chainId}. Add it to \`transports\`. If the \`wagmi\` config has a \`client\` instead, call \`restoreSession\` or \`useWallet\` first.`,
      );
    return transport({ chain }).request(request);
  };

  async function open(client: Client, topic: string, signal?: AbortSignal): Promise<Provider> {
    current?.close();
    const session = await openSession(client, topic, readFromNode);
    if (signal?.aborted) {
      // Another attempt may have opened its session in the meantime, and that one stays.
      session.close();
      throw signal.reason;
    }
    current = session;
    return session.provider;
  }

  /** One pairing code, from asking the relay for it to the wallet's answer. */
  async function pair(
    client: Client,
    onUri: (uri: string) => void,
    { signal, connected }: { signal: AbortSignal; connected: AbortSignal },
  ) {
    const proposal = client.connect({
      optionalNamespaces: {
        eip155: {
          chains: chains.map(({ id }) => `eip155:${id}`),
          methods: METHODS,
          events: EVENTS,
        },
      },
    });
    const onAbort = (): void => void callOff(client, proposal).catch(() => undefined);
    signal.addEventListener("abort", onAbort, { signal: connected });

    const waiting = new AbortController();
    try {
      const refused = relayRefusal(client, waiting.signal);
      const { uri, approval } = await within(
        Promise.race([proposal, refused]),
        RELAY_TIMEOUT_MS,
        "E_PAIRING_RELAY_UNREACHABLE",
      );
      if (uri) onUri(uri);
      return approval;
    } finally {
      waiting.abort();
    }
  }

  return {
    warm() {
      getClient(projectId, metadata).catch(() => undefined);
    },
    // The same id as `walletConnect()` from wagmi, so that apps can switch without surprises.
    id: "walletConnect",
    async connect({ onUri, signal }) {
      const connected = new AbortController();
      try {
        const client = await getClient(projectId, metadata);
        signal.throwIfAborted();
        const approval = await pair(client, onUri, { signal, connected: connected.signal });
        const { topic } = await approval();
        // Too late: `callOff` ends this session, and the others belong to whoever came next.
        signal.throwIfAborted();
        // The user has one wallet connected at a time, so older sessions have no use any more.
        endSessions(client, topic).catch(() => undefined);
        if (permissionsOf(client, topic).accounts.length === 0) {
          await client.disconnect({ topic, reason: ENDED });
          throw new CropsKitError("E_UNSUPPORTED_CHAIN");
        }
        const provider = await open(client, topic, signal);
        connected.abort();
        return provider;
      } catch (error) {
        throw explain(error);
      }
    },
    async restore() {
      try {
        const client = await getClient(projectId, metadata);
        const session = client.session
          .getAll()
          .filter(({ expiry }) => expiry * 1000 > Date.now())
          .at(-1);
        return session ? await open(client, session.topic) : null;
      } catch (error) {
        throw explain(error);
      }
    },
    async disconnect() {
      current?.close();
      current = undefined;
      try {
        await endSessions(await getClient(projectId, metadata));
      } catch (error) {
        throw explain(error);
      }
    },
  };
}

import type { UniversalProvider } from "@walletconnect/universal-provider";
import { within } from "./errors.ts";
import type { AppMetadata } from "./options.ts";

/** Speaks the WalletConnect protocol. One client can hold several sessions, each with a topic. */
export type Client = Awaited<ReturnType<typeof UniversalProvider.init>>["client"];

/** Starting the SDK only reads storage, which can hang forever when another tab blocks it. */
const START_TIMEOUT_MS = 10_000;

// Two clients on one page would answer each other's messages. A registered symbol keeps the one
// client through hot updates, and across two installed copies of this package.
const CLIENTS: unique symbol = Symbol.for("cropskit.walletconnect.clients");
type Starting = { client: Promise<Client> };
const shared: typeof globalThis & { [CLIENTS]?: Map<string, Promise<Starting>> } = globalThis;

async function start(projectId: string, metadata?: AppMetadata): Promise<Starting> {
  const sdk = await import("@walletconnect/universal-provider");
  const provider = sdk.UniversalProvider.init({
    projectId,
    // Without it, the SDK describes the app from the page's own tags.
    ...(metadata && { metadata }),
    telemetryEnabled: false,
    disableProviderPing: true,
  });
  // In an object, so that awaiting `start` waits only for the download.
  return { client: provider.then(({ client }) => client) };
}

/** Loads and starts the SDK, the first time it is asked for a project. */
export async function getClient(projectId: string, metadata?: AppMetadata): Promise<Client> {
  const clients = (shared[CLIENTS] ??= new Map());
  let starting = clients.get(projectId);
  if (!starting) {
    starting = start(projectId, metadata);
    clients.set(projectId, starting);
    // A failed start must not stop the user from trying again.
    starting.then(({ client }) => client).catch(() => clients.delete(projectId));
  }
  const { client } = await starting;
  return within(client, START_TIMEOUT_MS, "E_STORAGE_UNAVAILABLE");
}

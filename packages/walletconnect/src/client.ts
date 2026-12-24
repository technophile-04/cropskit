import type { UniversalProvider } from "@walletconnect/universal-provider";
import { within } from "./errors.ts";
import type { AppMetadata } from "./options.ts";

/** Speaks the WalletConnect protocol. One client can hold several sessions, each with a topic. */
export type Client = Awaited<ReturnType<typeof UniversalProvider.init>>["client"];

/** On a slow connection the SDK can take this long to arrive. */
const DOWNLOAD_TIMEOUT_MS = 20_000;
/** Starting the SDK only reads storage, which can hang forever when another tab blocks it. */
const START_TIMEOUT_MS = 10_000;

// Two clients on one page would answer each other's messages. A registered symbol keeps the one
// client through hot updates, and across two installed copies of this package.
const CLIENTS: unique symbol = Symbol.for("cropskit.walletconnect.clients");
const shared: typeof globalThis & { [CLIENTS]?: Map<string, Promise<Client>> } = globalThis;

/** Loads and starts the SDK, the first time it is asked for a project. */
export function getClient(projectId: string, metadata?: AppMetadata): Promise<Client> {
  const clients = (shared[CLIENTS] ??= new Map());

  async function start(): Promise<Client> {
    const sdk = await within(
      import("@walletconnect/universal-provider"),
      DOWNLOAD_TIMEOUT_MS,
      "E_PAIRING_RELAY_UNREACHABLE",
    );
    const client = sdk.UniversalProvider.init({
      projectId,
      // Without it, the SDK describes the app from the page's own tags.
      ...(metadata && { metadata }),
      telemetryEnabled: false,
      disableProviderPing: true,
    }).then((provider) => provider.client);
    // One that starts after we gave up on it still works, so the next try uses it.
    client.then(
      () => {
        if (!clients.has(projectId)) clients.set(projectId, client);
      },
      () => {},
    );
    return within(client, START_TIMEOUT_MS, "E_STORAGE_UNAVAILABLE");
  }

  const known = clients.get(projectId);
  if (known) return known;
  const starting = start();
  clients.set(projectId, starting);
  // Neither a failed start nor one that hangs may stop the user from trying again.
  starting.catch(() => clients.delete(projectId));
  return starting;
}

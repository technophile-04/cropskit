import {
  ConnectorUnavailableReconnectingError,
  createConnector,
  type CreateConnectorFn,
  ProviderNotFoundError,
} from "@wagmi/core";
import { type EIP1193Provider, getAddress } from "viem";
import { accountsOf, chainIdOf, connected, listen, switchChain } from "./eip1193.ts";

/**
 * Pairing Transport: a way to reach a wallet on another device. `pairingConnector` decides when each
 * method is called, so importing or creating a transport must not start anything.
 */
export type PairingTransport = {
  /** Becomes the id of the connector, so keep it the same between releases. */
  id: string;
  /**
   * Pairs with a wallet, after the user asked for it. Pass each code to show to `onUri`.
   *
   * Reject with a `TimeoutError` when the code expires. When `signal` aborts, make the code useless
   * and turn down a wallet that still approves.
   */
  connect(options: { onUri: (uri: string) => void; signal: AbortSignal }): Promise<EIP1193Provider>;
  /**
   * Reopens the session from an earlier visit without any UI, or resolves to `null` if it ended.
   * Called only in a browser that has paired before.
   */
  restore?(): Promise<EIP1193Provider | null>;
  /** Ends the current session on both sides. Called only when there should be one. */
  disconnect?(): Promise<void>;
};

export type PairingConnectorOptions = {
  transport: PairingTransport;
  /** Shown in the picker. */
  name: string;
  /** Shown in the picker: a URL or a data URI. */
  icon?: string;
};

/**
 * What `normalizeError` knows as `E_PAIRING_CANCELLED` and `E_PAIRING_EXPIRED`. Not a `CropsKitError`,
 * because that would bring the text of every error into an entry point that needs two.
 */
function pairingError(outcome: "Cancelled" | "Expired"): Error {
  const error = new Error(`Pairing ${outcome.toLowerCase()}. Connect again for a new code.`);
  error.name = `Pairing${outcome}Error`;
  return error;
}

/**
 * Turns any Pairing Transport into a `wagmi` connector. It sends each pairing URI as a `display_uri`
 * message, and leaves the transport alone until the user connects or has a session to restore.
 *
 * Calling `disconnect` while pairing calls it off, and so does connecting again.
 */
export function pairingConnector({
  transport,
  name,
  icon,
}: PairingConnectorOptions): CreateConnectorFn<EIP1193Provider | undefined> {
  type StorageItem = { [key: `${string}.paired`]: true };

  return createConnector<EIP1193Provider | undefined, Record<string, unknown>, StorageItem>(
    ({ chains, emitter, storage }) => {
      const pairedKey = `${transport.id}.paired` as const;
      let provider: EIP1193Provider | undefined;
      let stopListening: (() => void) | undefined;
      let pairing: AbortController | undefined;
      /** Changes whenever a session starts or ends, which makes a restore under way outdated. */
      let session = 0;

      /** Notes whether there is a session to restore, so that asking does not wake the transport. */
      async function remember(paired: boolean): Promise<void> {
        try {
          if (paired) await storage?.setItem(pairedKey, true);
          else await storage?.removeItem(pairedKey);
        } catch {
          // Storage that cannot be written cannot restore a session either.
        }
      }

      function endSession(): void {
        session += 1;
        provider = undefined;
        stopListening?.();
        stopListening = undefined;
      }

      async function pair(): Promise<EIP1193Provider> {
        pairing?.abort();
        const attempt = new AbortController();
        pairing = attempt;
        const { signal } = attempt;
        const onUri = (uri: string): void => {
          if (!signal.aborted) emitter.emit("message", { type: "display_uri", data: uri });
        };
        try {
          return await new Promise((resolve, reject) => {
            // Settles even if the transport ignores the signal.
            signal.addEventListener("abort", () => reject(signal.reason));
            transport.connect({ onUri, signal }).then(resolve, reject);
          });
        } catch (error) {
          if (signal.aborted) throw pairingError("Cancelled");
          if (error instanceof Error && error.name === "TimeoutError")
            throw pairingError("Expired");
          throw error;
        } finally {
          if (pairing === attempt) pairing = undefined;
        }
      }

      async function restore(): Promise<EIP1193Provider | undefined> {
        if (provider) return provider;
        const asked = session;
        if (!(await storage?.getItem(pairedKey))) return undefined;
        const restored = await transport.restore?.();
        if (asked !== session) return provider;
        provider = restored ?? undefined;
        if (!provider) await remember(false);
        return provider;
      }

      function ask(): EIP1193Provider {
        if (!provider) throw new ProviderNotFoundError();
        return provider;
      }

      return {
        id: transport.id,
        name,
        icon,
        type: "pairing",
        async connect(options = {}) {
          const next = options.isReconnecting ? await restore() : await pair();
          if (!next) throw new ConnectorUnavailableReconnectingError({ connector: { name } });
          endSession();
          provider = next;
          stopListening = listen(next, this);

          const accounts = await accountsOf(next);
          await remember(true);
          return connected(next, accounts, chains, options);
        },
        async disconnect() {
          pairing?.abort();
          const hadSession = provider !== undefined || (await storage?.getItem(pairedKey)) === true;
          endSession();
          await remember(false);
          if (hadSession) await transport.disconnect?.();
        },
        async getAccounts() {
          return accountsOf(ask());
        },
        async getChainId() {
          return chainIdOf(ask());
        },
        async getProvider() {
          return provider;
        },
        async isAuthorized() {
          return (await restore()) !== undefined && (await this.getAccounts()).length > 0;
        },
        async switchChain(options) {
          return switchChain(ask(), chains, options);
        },
        onAccountsChanged(accounts) {
          if (accounts.length === 0) this.onDisconnect();
          else emitter.emit("change", { accounts: accounts.map((a) => getAddress(a)) });
        },
        onChainChanged(chainId) {
          emitter.emit("change", { chainId: Number(chainId) });
        },
        onDisconnect() {
          endSession();
          void remember(false);
          emitter.emit("disconnect");
        },
      };
    },
  );
}

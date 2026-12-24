import {
  ConnectorUnavailableReconnectingError,
  createConnector,
  type CreateConnectorFn,
} from "@wagmi/core";
import type { EIP1193Provider } from "viem";
import { accountsOf, connected } from "./eip1193.ts";
import { ProviderHolder } from "./provider-holder.ts";

/**
 * Pairing Transport: a way to reach a wallet on another device. `pairingConnector` decides when each
 * method is called, so importing or creating a transport must not start anything.
 */
export type PairingTransport = {
  /** Becomes the id of the connector, so keep it the same between releases. */
  id: string;
  /**
   * Gets ready for `connect`, such as by downloading an SDK, when the user seems about to choose this
   * transport. Do not show UI, ask for a code or contact a relay yet, and keep failures quiet:
   * `connect` runs into them too, and can say why.
   */
  warm?(): void;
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
 * Lets a pairing connector get ready before the user chooses it, so that its code shows sooner. Call
 * it when they point at or focus its button, never on page load. Other connectors ignore it.
 */
export function warmUp(connector: object): void {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `wagmi` keeps what a connector adds, and leaves it out of the type.
  (connector as { warm?: () => void }).warm?.();
}

/**
 * What `normalizeError` knows as `E_PAIRING_CANCELLED` and `E_PAIRING_EXPIRED`. Not a `CropsKitError`,
 * because that would bring the text of every error into an entry point that needs two.
 */
const pairingError = (outcome: "Cancelled" | "Expired", options?: ErrorOptions): Error =>
  Object.assign(new Error("Connect again for a new pairing code.", options), {
    name: `Pairing${outcome}Error`,
  });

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
      const held = new ProviderHolder({
        chains,
        emitter,
        calledOff: () => pairingError("Cancelled"),
        onLost: () => void remember(false),
      });

      /** Notes whether there is a session to restore, so that asking does not wake the transport. */
      async function remember(paired: boolean): Promise<void> {
        try {
          if (paired) await storage?.setItem(pairedKey, true);
          else await storage?.removeItem(pairedKey);
        } catch {
          // Storage that cannot be written cannot restore a session either.
        }
      }

      async function pair(signal: AbortSignal): Promise<EIP1193Provider> {
        const onUri = (uri: string): void => {
          if (!signal.aborted) emitter.emit("message", { type: "display_uri", data: uri });
        };
        try {
          return await transport.connect({ onUri, signal });
        } catch (cause) {
          if (cause instanceof Error && cause.name === "TimeoutError")
            throw pairingError("Expired", { cause });
          throw cause;
        }
      }

      async function restore(): Promise<EIP1193Provider | undefined> {
        if (held.provider) return held.provider;
        const asked = held.generation;
        if (!(await storage?.getItem(pairedKey))) return undefined;
        const restored = await transport.restore?.();
        if (asked !== held.generation) return held.provider;
        if (restored) held.provider = restored;
        else await remember(false);
        return held.provider;
      }

      return {
        ...held.methods,
        id: transport.id,
        name,
        icon,
        type: "pairing",
        warm: () => transport.warm?.(),
        async connect(options = {}) {
          const { isReconnecting } = options;
          if (!isReconnecting) held.callOff();
          return held.attempt(async (signal) => {
            const next = isReconnecting ? await restore() : await pair(signal);
            if (!next) throw new ConnectorUnavailableReconnectingError({ connector: { name } });
            // Approved all the same, after `disconnect` found no session to end.
            if (signal.aborted && !held.provider && !isReconnecting) await transport.disconnect?.();
            signal.throwIfAborted();
            held.take(next);
            const accounts = await accountsOf(next);
            signal.throwIfAborted();
            await remember(true);
            // `disconnect` may have cleared the note while this was still being written.
            if (signal.aborted && !held.provider) await remember(false);
            signal.throwIfAborted();
            return connected(next, accounts, chains, options);
          });
        },
        async disconnect() {
          const session = held.provider ?? storage?.getItem(pairedKey);
          held.end();
          const hadSession = await session;
          await remember(false);
          if (hadSession) await transport.disconnect?.();
        },
        async isAuthorized() {
          const restored = await restore();
          return restored !== undefined && (await accountsOf(restored)).length > 0;
        },
      };
    },
  );
}

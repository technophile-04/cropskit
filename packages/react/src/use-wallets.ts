import { getWalletMeta, orderWallets, type ResolvedWalletMeta } from "@cropskit/core";
import { useMemo, useSyncExternalStore } from "react";
import { type Config, type Connector, useConfig } from "wagmi";
import { watchConnectors } from "wagmi/actions";

/** One row of a wallet picker. */
export type WalletOption = {
  connector: Connector;
  meta: ResolvedWalletMeta;
  /** The user connected this wallet last. */
  isRecent: boolean;
};

const toOptions = (
  connectors: readonly Connector[],
  recentConnectorId?: string | null,
): readonly WalletOption[] =>
  connectors.map((connector) => ({
    connector,
    meta: getWalletMeta(connector),
    isRecent: connector.id === recentConnectorId,
  }));

/** `injected()` as an app configures it: it speaks for whatever wallet is at `window.ethereum`. */
const isUnnamed = ({ type, rdns }: Connector): boolean => type === "injected" && !rdns;

/** The list before anything is known about the browser, so that server and first render agree. */
function optionsAnywhere(config: Config): readonly WalletOption[] {
  // oxlint-disable-next-line no-underscore-dangle -- `wagmi` has no public way to read announcements.
  const undiscovered = { ...config, _internal: { ...config._internal, mipd: undefined } };
  return toOptions(orderWallets(undiscovered).filter((connector) => !isUnnamed(connector)));
}

function createList(config: Config) {
  const anywhere = optionsAnywhere(config);
  let latest = anywhere;
  let recentConnectorId: string | null | undefined;

  /** Returns the same array until a row changes, as React requires of a snapshot. */
  const read = (): readonly WalletOption[] => {
    // oxlint-disable-next-line no-underscore-dangle -- see `optionsAnywhere`.
    const hasAnnounced = (config._internal.mipd?.getProviders().length ?? 0) > 0;
    const canInject = hasAnnounced || Reflect.get(window, "ethereum") !== undefined;
    const wallets = orderWallets(config, { recentConnectorId });
    const next = toOptions(
      canInject ? wallets : wallets.filter((connector) => !isUnnamed(connector)),
      recentConnectorId,
    );
    const isSame =
      next.length === latest.length &&
      next.every(
        ({ connector, isRecent }, row) =>
          connector === latest[row]?.connector && isRecent === latest[row].isRecent,
      );
    if (!isSame) latest = next;
    return latest;
  };

  const subscribe = (onChange: () => void): (() => void) => {
    const refresh = async (): Promise<void> => {
      try {
        recentConnectorId = await config.storage?.getItem("recentConnectorId");
      } catch {
        // Storage that cannot be read costs us only the hint.
      }
      onChange();
    };
    void refresh();
    // `wagmi` stores the id of a wallet just before it makes that wallet the current one.
    const unsubscribe = config.subscribe(({ current }) => current, refresh);
    const unwatch = watchConnectors(config, { onChange });
    // What wallets without EIP-6963 fire when they inject themselves late.
    window.addEventListener("ethereum#initialized", onChange);
    return () => {
      unsubscribe();
      unwatch();
      window.removeEventListener("ethereum#initialized", onChange);
    };
  };

  return { read, subscribe, readOnServer: () => anywhere };
}

/**
 * The wallets to show in a picker, best guess first: installed ones, with the one used last ahead of
 * its peers. The list grows as extensions announce themselves. `injected()` is left out when the
 * browser has nothing for it to connect to, so an empty list means the user has no way to connect.
 *
 * On the server and while hydrating it holds only the wallets that work in any browser.
 */
export function useWallets(): readonly WalletOption[] {
  const config = useConfig();
  const list = useMemo(() => createList(config), [config]);
  return useSyncExternalStore(list.subscribe, list.read, list.readOnServer);
}

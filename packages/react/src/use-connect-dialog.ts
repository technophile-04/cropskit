import { type ConnectAttempt, type CropsKitError, getWalletMeta } from "@cropskit/core";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type Connector, useConfig } from "wagmi";
import { isComputer, linksFor, type MobileLink, type MobileWallet } from "./mobile-links.ts";
import { type ConnectFlowOptions, useConnectFlow } from "./use-connect-flow.ts";
import { useWallet } from "./use-wallet.ts";
import { useWallets, type WalletOption } from "./use-wallets.ts";

/** A section of the picker. `group` is the wallet's own, or `"other"` if it names none. */
export type WalletGroup = { group: string; wallets: readonly WalletOption[] };

/** What a connect dialog has to show. */
export type ConnectView =
  | {
      name: "picker";
      groups: readonly WalletGroup[];
      /** Wallet apps on this device. Empty where links cannot open any. */
      links: readonly MobileLink[];
      /**
       * The links have no `href` until they are `ready`. `setOpen(true)` prepares those that a picker
       * shows as `idle`, and `retry` those that `failed`.
       */
      linksStatus: "idle" | "pending" | "ready" | "failed";
    }
  /** This browser has no way to connect. */
  | { name: "empty" }
  | { name: "pending"; connector: Connector; delayed: boolean }
  /** `uri` is missing until the relay answers, and `expiresAt` if the code does not say. */
  | { name: "qr"; connector: Connector; uri: string | undefined; expiresAt: number | undefined }
  /** The user tapped the link of a wallet app. */
  | { name: "handoff"; link: MobileLink }
  /** The page is still in front two seconds later, so the app is probably not installed. */
  | { name: "fallback"; link: MobileLink }
  | { name: "expired"; connector: Connector }
  | { name: "error"; connector: Connector; error: CropsKitError }
  /**
   * The wallet said yes, and the dialog closes by itself in a moment. `from` is what it showed until
   * then, so that the same screen can finish instead of making way for another one.
   */
  | { name: "connected"; from: WaitingView };

type WaitingView = Extract<ConnectView, { name: "pending" | "qr" | "handoff" | "fallback" }>;

export type ConnectDialogOptions = ConnectFlowOptions & {
  /** Wallet apps to link to, mostly on a phone. They need a connector that pairs. */
  mobileWallets?: readonly MobileWallet[] | undefined;
};

export type ConnectDialog = {
  /** `false` while a wallet that opens its own UI is in front. */
  isOpen: boolean;
  /**
   * Closing calls off whatever is under way. Opening prepares the links on a phone. On a computer they
   * stay `idle`, and a second `setOpen(true)` from the picker prepares them.
   */
  setOpen: (isOpen: boolean) => void;
  /**
   * Opens the picker for a part of the page that is there by itself. Nobody asked for the links yet,
   * so it prepares none, and contacts no relay.
   */
  browse: () => void;
  /** Stays as it was while the dialog closes, so that an exit animation has something to show. */
  view: ConnectView;
  /** Asks this wallet, instead of any other. Opens the dialog if it is closed. */
  choose: (connector: Connector) => void;
  /** Call it from the link's `onClick`, and let the browser follow the link. */
  follow: (walletId: string) => void;
  /** From a link to the QR code of the same pairing. */
  showCode: () => void;
  /** Asks the same wallet again, or replaces an expired code. */
  retry: () => void;
  /** Calls off the attempt and returns to the picker. */
  back: () => void;
};

/** How the user got to where they are. What they see then follows from the Connection Attempt. */
type Path =
  | { by: "browsing" }
  | { by: "choosing" }
  | { by: "link"; walletId: string; stalled: boolean };

const BROWSING: Path = { by: "browsing" };
const CHOOSING: Path = { by: "choosing" };
const NO_WALLETS: readonly MobileWallet[] = [];
const FALLBACK_AFTER_MS = 2_000;
/** Long enough to see that it worked, short enough not to wait for. */
const CONNECTED_FOR_MS = 750;

/** Named groups in a fixed order, with an app's own ones between them. Nobody can pay to move up. */
const FIRST_GROUPS = ["installed", "other", "mobile", "social", "hardware"];
const isDev = ([group]: [string, unknown]): boolean => group === "dev";

function toGroups(wallets: readonly WalletOption[]): readonly WalletGroup[] {
  const groups = new Map<string, WalletOption[]>(FIRST_GROUPS.map((group) => [group, []]));
  for (const option of wallets) {
    const group = option.meta.group ?? (pairs(option.connector) ? "mobile" : "other");
    groups.set(group, [...(groups.get(group) ?? []), option]);
  }
  return [...groups]
    .toSorted((a, b) => Number(isDev(a)) - Number(isDev(b)))
    .filter(([, members]) => members.length > 0)
    .map(([group, members]) => ({ group, wallets: members }));
}

const pairs = (connector: Connector): boolean => connector.type === "pairing";

/** WalletConnect's URIs say when they expire, in seconds. */
function expiryOf(uri: string | undefined): number | undefined {
  const [, seconds] = uri?.match(/[?&]expiryTimestamp=(\d+)/) ?? [];
  return seconds === undefined ? undefined : Number(seconds) * 1_000;
}

/** Whether `uri` has expired. Reads the clock each second, because timers stop while a device sleeps. */
function useIsExpired(uri: string | undefined): boolean {
  const [expired, setExpired] = useState<string>();
  useEffect(() => {
    const expiresAt = expiryOf(uri);
    if (expiresAt === undefined) return undefined;
    const timer = setInterval(() => {
      if (Date.now() >= expiresAt) setExpired(uri);
    }, 1_000);
    return () => clearInterval(timer);
  }, [uri]);
  return uri !== undefined && expired === uri;
}

/** Runs `onStalled` once the page has been in front for two seconds on end. */
function useStalled(isWaiting: boolean, onStalled: () => void): void {
  useEffect(() => {
    if (!isWaiting) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const restart = (): void => {
      clearTimeout(timer);
      if (document.visibilityState === "visible") timer = setTimeout(onStalled, FALLBACK_AFTER_MS);
    };
    restart();
    document.addEventListener("visibilitychange", restart);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", restart);
    };
  }, [isWaiting, onStalled]);
}

/** Calls the pairing off on the relay too, as soon as the attempt ends without a session. */
function usePairingCleanup(attempt: ConnectAttempt): void {
  const config = useConfig();
  const isPairing =
    attempt.status === "pending" && (pairs(attempt.connector) || attempt.uri !== undefined);
  const connector = isPairing ? attempt.connector : undefined;
  const latest = useRef(attempt);
  // Before the clean-up below, which asks how the attempt ended.
  useLayoutEffect(() => {
    latest.current = attempt;
  });
  useEffect(() => {
    if (!connector) return undefined;
    return () => {
      if (config.state.connections.has(connector.uid)) return;
      const { current } = latest;
      // Another dialog of this app asked for a code, which is not ours to call off.
      if (current.status === "failed" && current.error.code === "E_PAIRING_CANCELLED") return;
      // The user moved on. A relay that cannot be told lets the code expire.
      connector.disconnect().catch(() => undefined);
    };
  }, [config, connector]);
}

function toView(
  attempt: ConnectAttempt,
  path: Path,
  wallets: readonly WalletOption[],
  mobileWallets: readonly MobileWallet[],
  isExpired: boolean,
  wantsLinks: boolean,
): ConnectView {
  const uri = attempt.status === "pending" && !isExpired ? attempt.uri : undefined;
  if (path.by === "browsing" || attempt.status === "idle") {
    if (wallets.length === 0) return { name: "empty" };
    const canPair = wallets.some(({ connector }) => pairs(connector));
    const links = canPair ? linksFor(mobileWallets, uri) : [];
    const hasFailed = isExpired || attempt.status === "failed";
    const progress = uri === undefined ? "pending" : "ready";
    const linksStatus =
      links.length === 0 || !wantsLinks ? "idle" : hasFailed ? "failed" : progress;
    return { name: "picker", groups: toGroups(wallets), links, linksStatus };
  }

  const { connector } = attempt;
  if (attempt.status === "failed") {
    const { error } = attempt;
    const tookTooLong = error.code === "E_CONNECT_TIMEOUT" && pairs(connector);
    if (tookTooLong || error.code === "E_PAIRING_EXPIRED") return { name: "expired", connector };
    return { name: "error", connector, error };
  }
  if (isExpired) return { name: "expired", connector };
  if (path.by === "link") {
    const link = linksFor(mobileWallets, uri).find(({ wallet }) => wallet.id === path.walletId);
    if (link) return { name: path.stalled ? "fallback" : "handoff", link };
  }
  if (pairs(connector) || uri !== undefined)
    return { name: "qr", connector, uri, expiresAt: expiryOf(uri) };
  return { name: "pending", connector, delayed: attempt.delayed };
}

/** State that goes back to `undefined` by itself. */
function useMoment<Value>(ms: number) {
  const [value, setValue] = useState<Value>();
  useEffect(() => {
    if (value === undefined) return undefined;
    const timer = setTimeout(() => setValue(undefined), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return [value, setValue] as const;
}

/** What to do about a wallet with its own UI, which hides ours while it shows. */
function externalPhase(attempt: ConnectAttempt): "showing" | "declined" | "ignored" | undefined {
  if (attempt.status === "idle" || getWalletMeta(attempt.connector).presents !== "external")
    return undefined;
  if (attempt.status === "pending") return "showing";
  // The user has just closed that UI, or left it alone for minutes. Neither needs a second
  // explanation from us.
  if (attempt.error.code === "E_USER_REJECTED") return "declined";
  return attempt.error.code === "E_CONNECT_TIMEOUT" ? "ignored" : undefined;
}

const CLOSED_VIEW: ConnectView = { name: "empty" };

const isWaiting = (view: ConnectView): view is WaitingView =>
  ["pending", "qr", "handoff", "fallback"].includes(view.name);

/**
 * Everything a connect dialog does, without drawing it: the picker, one Connection Attempt at a
 * time, pairing codes, and links to wallet apps. `@cropskit/ui` is built on it.
 *
 * Nothing starts until the dialog opens. On a phone, opening it prepares the links, because Safari
 * only opens an app from a link that was ready before the tap. A computer waits until the user asks for
 * them, and so does a picker that is in the page from the start, which opens with `browse` instead.
 */
export function useConnectDialog({
  mobileWallets = NO_WALLETS,
  ...options
}: ConnectDialogOptions = {}): ConnectDialog {
  const wallets = useWallets();
  const wallet = useWallet();
  const { attempt, connect, cancel, retry: askAgain, reset } = useConnectFlow(options);
  const [wantsOpen, setWantsOpen] = useState(false);
  const [wantsLinks, setWantsLinks] = useState(true);
  const [path, setPath] = useState<Path>(BROWSING);
  const [shown, setShown] = useState(CLOSED_VIEW);

  const isExpired = useIsExpired(attempt.status === "pending" ? attempt.uri : undefined);
  usePairingCleanup(attempt);
  useStalled(
    path.by === "link" && attempt.status === "pending",
    useCallback(
      () => setPath((current) => (current.by === "link" ? { ...current, stalled: true } : current)),
      [],
    ),
  );

  const isConnected = "address" in wallet;
  const [connected, setConnected] = useMoment<ConnectView>(CONNECTED_FOR_MS);
  if (wantsOpen && isConnected) {
    setWantsOpen(false);
    // Nothing to celebrate if the wallet has shown its own UI, or connected in another way.
    if (isWaiting(shown)) setConnected({ name: "connected", from: shown });
  }

  const external = externalPhase(attempt);
  if (wantsOpen && external === "ignored") setWantsOpen(false);
  const isOpen = isConnected ? connected !== undefined : wantsOpen && external === undefined;

  const live = useMemo(() => {
    if (!isOpen) return undefined;
    return connected ?? toView(attempt, path, wallets, mobileWallets, isExpired, wantsLinks);
  }, [isOpen, connected, attempt, path, wallets, mobileWallets, isExpired, wantsLinks]);
  if (live && live !== shown) setShown(live);

  const stop = (): void => {
    cancel();
    reset();
  };
  const back = (withLinks = wantsLinks): void => {
    stop();
    setPath(BROWSING);
    setWantsLinks(withLinks);
    const pairing = wallets.find(({ connector }) => pairs(connector));
    if (withLinks && pairing && linksFor(mobileWallets, undefined).length > 0)
      connect(pairing.connector);
  };
  const open = (withLinks: boolean): void => {
    setWantsOpen(true);
    setConnected(undefined);
    back(withLinks);
  };
  const backRef = useRef(back);
  useEffect(() => {
    backRef.current = back;
  });
  useEffect(() => {
    if (external === "declined") backRef.current();
  }, [external]);
  return {
    isOpen,
    view: live ?? shown,
    setOpen(next) {
      if (next) {
        // Most people at a computer want something else than a wallet app on it.
        open(!isComputer() || live?.name === "picker");
        return;
      }
      setWantsOpen(false);
      setConnected(undefined);
      stop();
    },
    browse: () => open(false),
    choose(connector) {
      // The way back leads to a picker that this user has not seen yet.
      if (!wantsOpen && isComputer()) setWantsLinks(false);
      setWantsOpen(true);
      setConnected(undefined);
      setPath(CHOOSING);
      connect(connector);
    },
    follow: (walletId) => setPath({ by: "link", walletId, stalled: false }),
    showCode: () => setPath(CHOOSING),
    retry() {
      // The app that was to be opened needs a tap on the new link.
      if (path.by === "link") setPath(BROWSING);
      askAgain();
    },
    back: () => back(),
  };
}

import { sessionConnector } from "@cropskit/core/session";
import { ICON } from "./icon.ts";

export type SafeWalletOptions = {
  /**
   * Which sites may answer as Safe. By default only Safe's own, https://app.safe.global. Add the
   * origin of a self-hosted one, anchored with `^` and `$`.
   */
  allowedDomains?: RegExp[];
  /** How long Safe may take to answer before the page counts as not opened in it. Defaults to 1500. */
  timeoutMs?: number;
};

type Session = Parameters<typeof sessionConnector>[0]["session"];
type Provider = Awaited<ReturnType<Session["login"]>>;

/** Any page can put the app in an iframe and claim to be a Safe, so it has to be this one. */
const OFFICIAL = [/^https:\/\/app\.safe\.global$/];
/** Lets a user who disconnected stay so on a reload. A new tab starts over. */
const LEFT = "cropskit.safe.left";
/** What `restore` may take on top of the handshake, to load Safe's SDK. */
const LOADING_MS = 1_500;

const NOT_IN_SAFE =
  "This page is not open in Safe. Open it from the Apps section of https://app.safe.global.";

/** Server code and pages that no site embeds cannot be in Safe, and need not load its SDK. */
const isEmbedded = (): boolean => typeof window !== "undefined" && window.parent !== window;

/** Asks the embedding site for its Safe. A site that is not Safe never answers. */
async function openProvider(allowedDomains: RegExp[], timeoutMs: number) {
  const [{ default: SafeAppsSDK }, { SafeAppProvider }] = await Promise.all([
    import("@safe-global/safe-apps-sdk"),
    import("@safe-global/safe-apps-provider"),
  ]);
  const sdk = new SafeAppsSDK({ allowedDomains });
  const expired = new Promise<undefined>((resolve) => {
    setTimeout(resolve, timeoutMs);
  });
  const info = await Promise.race([sdk.safe.getInfo(), expired]).catch((cause: unknown) => {
    // Something did answer, which only happens when Safe or its user turns the app down.
    throw Object.assign(new Error("Safe declined to connect.", { cause }), { code: 4001 });
  });
  if (!info) throw new Error(NOT_IN_SAFE);

  const provider = new SafeAppProvider(info, sdk);
  const request = provider.request.bind(provider);
  provider.request = async (args) => {
    if (args.method !== "wallet_switchEthereumChain") return request(args);
    if (Number(args.params?.[0]?.chainId) === info.chainId) return null;
    throw new Error("A Safe stays on its own chain. Open one on the other chain in Safe.");
  };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- an EIP-1193 provider, typed loosely.
  return provider as unknown as Provider;
}

/**
 * Connects an app that is open in Safe to that Safe, without the user having to do anything.
 * Elsewhere it stays out of the picker and out of the way.
 */
export function safeWallet({
  allowedDomains = OFFICIAL,
  timeoutMs = 1_500,
}: SafeWalletOptions = {}): ReturnType<typeof sessionConnector> {
  let opening: Promise<Provider> | undefined;
  let hasLeft = false;

  function open(): Promise<Provider> {
    if (!isEmbedded()) return Promise.reject(new Error(NOT_IN_SAFE));
    if (!opening) {
      opening = openProvider(allowedDomains, timeoutMs);
      opening.catch(() => {
        opening = undefined;
      });
    }
    return opening;
  }

  /** `sessionStorage` throws in an embedded page when the browser blocks third-party storage. */
  function setLeft(next: boolean): void {
    hasLeft = next;
    try {
      if (next) window.sessionStorage.setItem(LEFT, "1");
      else window.sessionStorage.removeItem(LEFT);
    } catch {
      // Then the app connects again on a reload.
    }
  }
  function wasLeft(): boolean {
    try {
      return hasLeft || window.sessionStorage.getItem(LEFT) !== null;
    } catch {
      return hasLeft;
    }
  }

  const restore: Session["restore"] = async () => (!isEmbedded() || wasLeft() ? null : open());

  return sessionConnector({
    id: "safe",
    name: "Safe",
    icon: ICON,
    meta: { listed: false },
    restoreTimeoutMs: timeoutMs + LOADING_MS,
    session: {
      restore,
      async login() {
        const provider = await open();
        setLeft(false);
        return provider;
      },
      async logout() {
        if (isEmbedded()) setLeft(true);
      },
      subscribe(onChange) {
        let isActive = true;
        restore().then(
          (provider) => {
            // The user may have disconnected since.
            if (provider && isActive && !wasLeft()) onChange(provider);
          },
          () => undefined,
        );
        return () => {
          isActive = false;
        };
      },
    },
  });
}

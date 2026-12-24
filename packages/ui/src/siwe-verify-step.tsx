import { Dialog } from "@base-ui/react/dialog";
import type { CropsKitError } from "@cropskit/core";
import type { SiweAdapter } from "@cropskit/core/siwe";
import { useWallet } from "@cropskit/react";
import { type SiweState, useSiwe } from "@cropskit/react/siwe";
import { type ReactNode, useRef, useState, useSyncExternalStore } from "react";
import { WalletIcon } from "./icon.tsx";
import { Notice, Panel, type PortalContainer } from "./surface.tsx";

export type SiweVerifyStepProps = {
  /** How to reach your server. Create it once, outside of your components. */
  adapter: SiweAdapter;
  /** A line for the user to read in the wallet. */
  statement?: string;
  /** Where to mount the dialog. Defaults to `<body>`. */
  portalContainer?: PortalContainer;
};

/**
 * Asks a user who connected to sign in as well. It opens by itself while the connected account is not
 * signed in. A user who closes it stays connected, and sees it again for another account, or when
 * your app calls `signIn` of `useSiwe` with the same adapter.
 */
export function SiweVerifyStep({
  adapter,
  statement,
  portalContainer,
}: SiweVerifyStepProps): ReactNode {
  const wallet = useWallet();
  const { session, signIn, cancel } = useSiwe(adapter);
  const [declinedBy, setDeclinedBy] = useState<string>();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const account = "address" in wallet ? wallet : undefined;
  const { status } = session;
  const isWanted =
    account !== undefined &&
    (status === "signing" ||
      status === "failed" ||
      (status === "signed-out" && account.address !== declinedBy));
  const isConnecting = useIsConnecting(isWanted);
  return (
    <Dialog.Root
      open={isWanted && !isConnecting}
      onOpenChange={() => {
        cancel();
        setDeclinedBy(account?.address);
      }}
    >
      <Dialog.Portal container={portalContainer}>
        <Dialog.Backdrop data-cropskit="" data-slot="backdrop" />
        <Dialog.Popup
          data-cropskit=""
          data-slot="siwe-modal"
          data-state={STATES[status]}
          data-view={status}
          data-error-code={status === "failed" ? session.error.code : undefined}
          initialFocus={titleRef}
        >
          <Panel
            kit={Dialog}
            title={titleOf(session)}
            titleRef={titleRef}
            view={status}
            screen="sign-in"
          >
            {account && (
              <Notice icon={<WalletIcon {...account.connector} />} progress={PROGRESS[status]}>
                <Body
                  session={session}
                  wallet={account.connector.name}
                  onSignIn={() => signIn(statement === undefined ? {} : { statement })}
                />
              </Notice>
            )}
          </Panel>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const isConnectDialogShown = (): boolean =>
  document.querySelector('[data-slot="connect-modal"]') !== null;
function watchPage(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.body, { childList: true, subtree: true });
  return () => observer.disconnect();
}
const watchNothing = (): (() => void) => () => {};

/**
 * Whether the connect dialog is still there. It stays for a moment after connecting, then hands the
 * focus back to its button, and would take it from a dialog that opened in the meantime.
 */
function useIsConnecting(isWatching: boolean): boolean {
  return useSyncExternalStore(
    isWatching ? watchPage : watchNothing,
    isConnectDialogShown,
    () => false,
  );
}

const STATES: Partial<Record<SiweState["status"], string>> = {
  "signed-out": "idle",
  signing: "pending",
  failed: "failed",
  "signed-in": "connected",
};
const PROGRESS: Partial<Record<SiweState["status"], "waiting" | "connected" | "failed">> = {
  signing: "waiting",
  failed: "failed",
  "signed-in": "connected",
};

const isDeclined = ({ code }: CropsKitError): boolean => code === "E_USER_REJECTED";

function titleOf(session: SiweState): string {
  if (session.status === "signing") return "Waiting for signature…";
  if (session.status === "signed-in") return "Signed in";
  if (session.status !== "failed") return "Verify your account";
  return isDeclined(session.error) ? "Sign-in declined" : "Couldn’t sign in";
}

type BodyProps = { session: SiweState; wallet: string; onSignIn: () => void };

function Body({ session, wallet, onSignIn }: BodyProps): ReactNode {
  if (session.status === "failed") {
    const { error } = session;
    return (
      <>
        <div role="alert">
          <p data-slot="status">
            {isDeclined(error)
              ? "You declined the request. Try again when you’re ready."
              : error.message}
          </p>
          {!isDeclined(error) && <p data-slot="remediation">{error.remediation}</p>}
        </div>
        <button type="button" data-slot="retry" data-primary="" onClick={onSignIn}>
          Try again
        </button>
      </>
    );
  }
  if (session.status === "signing" || session.status === "signed-in")
    return (
      <p key={session.status} data-slot="status" role="status">
        {session.status === "signing" ? `Confirm the sign-in in ${wallet}.` : "You’re signed in."}
      </p>
    );
  return (
    <>
      <p data-slot="status">
        Sign a message to prove that this account is yours. It’s free and sends no transaction.
      </p>
      <button type="button" data-slot="sign-in" data-primary="" onClick={onSignIn}>
        Sign in
      </button>
    </>
  );
}

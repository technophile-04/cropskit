import "@cropskit/ui/styles.css";
import "./styles/slop.css";
import "./styles/win95.css";
import { useWallet } from "@cropskit/react";
import { ConnectButton } from "@cropskit/ui";
import { base as baseWallet, metaMask, rabby, rainbow } from "@cropskit/walletconnect/catalog";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
} from "react";
import { Sandbox } from "@/lib/sandbox/sandbox";
import { KIT_CODE, ScanButton } from "@/lib/sandbox/scan-button";
import type { StageRequest, Surface } from "./on-stage";
import { Preview } from "./preview";
import { type AppId, type Setup, SETUPS } from "./setups";
import { CommandButton } from "./styles/command";

const PHONE_WALLETS = [metaMask, rainbow, rabby, baseWallet];

/** An app, and the state that it goes to. */
export type Staging = { app: AppId; request: StageRequest | undefined };

type Props = Staging & {
  /** What was ready last. It stays in sight until this one is ready too. */
  staged: Staging | undefined;
  onReady: (staging: Staging) => void;
  /** Draws the wallet with components of its own, on the same hooks. */
  isHeadless: boolean;
  /** The themed part of the page. */
  stage: RefObject<HTMLElement | null>;
  /** Inside the stage, so that dialogs get the theme too. */
  portal: RefObject<HTMLElement | null>;
  /** The surfaces that the visitor has found already. */
  found: readonly Surface[];
  /** The one that is open now. */
  open: Surface | undefined;
  onClose: () => void;
};

/** An app that is all wallet. A config cannot change its wallets, so another app takes its place. */
export default function LiveStage(props: Props): ReactNode {
  const { app, staged } = props;
  const scene = useRef<HTMLDivElement>(null);
  // Another app is all new elements, and those of the kit fade in. A button that says the same as the
  // last one would blink.
  useLayoutEffect(() => {
    for (const animation of scene.current?.getAnimations({ subtree: true }) ?? [])
      if (animation instanceof CSSTransition) animation.finish();
  }, [staged?.app]);
  return (
    <div ref={scene} className="pg-scene" data-request={staged?.request?.count}>
      {staged && staged.app !== app && <App key={staged.app} {...props} {...staged} />}
      <App key={app} {...props} />
    </div>
  );
}

const App = (props: Props): ReactNode => (
  <Sandbox create={SETUPS[props.app]}>{(setup) => <Scene {...props} setup={setup} />}</Sandbox>
);

/** How long the last app may cover for one that is slow. Then the visitor sees how far that one is. */
const PATIENCE_MS = 1_000;

/** Whether an app is on the stage, and whether it got to where it goes. */
function useTurn({ app, request, staged, ...props }: Props) {
  const isShown = !staged || staged.app === app;
  const isReady = staged?.app === app && staged.request === request;
  const { status } = useWallet();
  // A preview knows by itself when it is ready.
  const isSettled = !request && status !== "loading";
  const onReady = (): void => props.onReady({ app, request });
  const show = useEffectEvent(onReady);
  useEffect(() => {
    if (isReady) return undefined;
    const timer = setTimeout(show, isSettled ? 0 : PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [isReady, isSettled, request]);
  return { isShown, isReady, onReady };
}

/** One app, which draws nothing until it is its turn. */
function Scene(props: Props & { setup: Setup }): ReactNode {
  const { app, request, staged, setup, isHeadless, stage, portal, found, open } = props;
  const { scan, approve } = setup;
  const { isShown, isReady, onReady } = useTurn(props);
  /** Whether there is a state on the stage, be it this one or the last. */
  const hasPreview = request !== undefined && staged?.request !== undefined;
  return (
    <>
      {isShown &&
        (isHeadless ? (
          <CommandButton />
        ) : (
          <ConnectButton
            showBalance
            resolveEns
            mobileWallets={app === "yours" ? PHONE_WALLETS : undefined}
            portalContainer={portal}
          />
        ))}
      {/* It disconnects whoever is in its way, which must never be a wallet of the visitor. */}
      {request && app !== "yours" && (
        <Preview
          request={request}
          isShown={isShown && hasPreview}
          isReady={isReady}
          isHeadless={isHeadless}
          stage={stage}
          // Nobody presses a button to see it wait.
          delayedMs={app === "locked" ? 1_500 : undefined}
          approve={approve}
          onReady={onReady}
          onClose={props.onClose}
        />
      )}
      {isShown && !hasPreview && <Cue isHeadless={isHeadless} found={found} open={open} />}
      {isShown && scan && (
        <ScanButton stage={stage} selector={`${KIT_CODE}, .command-code`} onScan={scan}>
          Simulate scan
        </ScanButton>
      )}
    </>
  );
}

const CUES: Record<Surface, string> = {
  modal: "Click to open the Connect Modal",
  popover: "Click to inspect Account, Receive QR & Switch Network",
};
const HEADLESS_CUES: Record<Surface, string> = {
  modal: "Click to open the command palette",
  popover: "Click to switch network, copy the address or disconnect",
};

type CueProps = Pick<Props, "isHeadless" | "found" | "open">;

/** Says what the button opens, until the visitor has seen that. */
function Cue({ isHeadless, found, open }: CueProps): ReactNode {
  const { status } = useWallet();
  const surface: Surface = status === "disconnected" ? "modal" : "popover";
  const isShown = status !== "loading" && !open && !found.includes(surface);
  return (
    <p className="pg-cue" data-shown={isShown}>
      <svg viewBox="0 0 24 32" aria-hidden="true">
        <path d="M12 30V3M5 10l7-7 7 7" />
      </svg>
      {(isHeadless ? HEADLESS_CUES : CUES)[surface]}
    </p>
  );
}

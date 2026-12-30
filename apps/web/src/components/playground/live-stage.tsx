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
  useState,
} from "react";
import { Sandbox } from "@/lib/sandbox/sandbox";
import { KIT_CODE, ScanButton } from "@/lib/sandbox/scan-button";
import { appOf, keyOf, type Staging, type Surface } from "./on-stage";
import { Preview } from "./preview";
import { type AppId, type Setup, SETUPS } from "./setups";
import { CommandButton } from "./styles/command";

const PHONE_WALLETS = [metaMask, rainbow, rabby, baseWallet];

/**
 * How far an app is on its way to what the visitor asked for. It is `hidden` while another one is on
 * the stage. If it is there itself, it is `arriving`, and goes on with what it showed last.
 */
export type Phase = "hidden" | "arriving" | "ready";

type StageProps = {
  /** Draws the wallet with components of its own, on the same hooks. */
  isHeadless: boolean;
  /** The themed part of the page. */
  stage: RefObject<HTMLElement | null>;
  /** The surfaces that the visitor has found already. */
  found: readonly Surface[];
  /** The one that is open now. */
  open: Surface | undefined;
  onClose: () => void;
};

/** An app that is all wallet. A config cannot change its wallets, so another app takes its place. */
export default function LiveStage({ asked, ...props }: StageProps & { asked: Staging }): ReactNode {
  /** What is in sight, until the next one is ready too. A state is never the first, but follows on a button. */
  const [shown, setShown] = useState<Staging>(
    asked.view === "button" ? asked : { view: "button", source: "sandbox" },
  );
  /** Inside the stage, so that dialogs get the theme too. */
  const portal = useRef<HTMLDivElement>(null);
  const app = appOf(asked);
  const isReady = keyOf(shown) === keyOf(asked);
  const isReplaced = appOf(shown) !== app;
  const scene = useScene(appOf(shown), isReady);
  const common = { ...props, portal, shown, onReady: () => setShown(asked) };
  return (
    <>
      {/* Nobody can use what is about to go. */}
      <div ref={scene} className="pg-scene" data-staged={keyOf(shown)} inert={!isReady}>
        {isReplaced && <App key={appOf(shown)} {...common} staging={shown} phase="ready" />}
        <App
          key={app}
          {...common}
          staging={asked}
          phase={isReady ? "ready" : isReplaced ? "hidden" : "arriving"}
        />
      </div>
      <div ref={portal} inert={!isReady} />
    </>
  );
}

/** Makes one app take the place of another as if it had been there all along. */
function useScene(app: AppId, isReady: boolean): RefObject<HTMLDivElement | null> {
  const scene = useRef<HTMLDivElement>(null);
  // It is all new elements, and those of the kit fade in. A button that says the same as the last one
  // would blink.
  useLayoutEffect(() => {
    for (const animation of scene.current?.getAnimations({ subtree: true }) ?? [])
      if (animation instanceof CSSTransition) animation.finish();
  }, [app]);

  const hadFocus = useRef(false);
  useLayoutEffect(() => {
    if (!isReady) hadFocus.current = scene.current?.contains(document.activeElement) ?? false;
    // The visitor may have gone elsewhere in the meantime.
    else if (hadFocus.current && document.activeElement === document.body)
      scene.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [isReady]);
  return scene;
}

type AppProps = StageProps & {
  staging: Staging;
  phase: Phase;
  shown: Staging;
  portal: RefObject<HTMLElement | null>;
  onReady: () => void;
};

const App = (props: AppProps): ReactNode => (
  <Sandbox create={SETUPS[appOf(props.staging)]}>
    {(setup) => <Scene {...props} setup={setup} />}
  </Sandbox>
);

/** How long the last one may cover for one that is slow. Then the visitor sees how far that one is. */
const PATIENCE_MS = 1_000;

/** Ends the wait for an app. A state says by itself when it is there. */
function useDeadline({ staging, phase, onReady }: AppProps): void {
  const { status } = useWallet();
  const isSettled = staging.view === "button" && status !== "loading";
  const isReady = phase === "ready";
  const key = keyOf(staging);
  const show = useEffectEvent(onReady);
  useEffect(() => {
    if (isReady) return undefined;
    const timer = setTimeout(show, isSettled ? 0 : PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [isReady, isSettled, key]);
}

/** One app, which draws nothing until it is its turn. */
function Scene(props: AppProps & { setup: Setup }): ReactNode {
  const { staging, phase, shown, setup, isHeadless, stage, portal, found, open } = props;
  const { scan, approve } = setup;
  useDeadline(props);
  const app = appOf(staging);
  const isShown = phase !== "hidden";
  /** Whether there is a state on the stage, be it this one or the last. */
  const hasState = staging.view === "state" && shown.view === "state";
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
      {staging.view === "state" && (
        <Preview
          state={staging}
          phase={hasState ? phase : "hidden"}
          isHeadless={isHeadless}
          stage={stage}
          // Nobody presses a button to see it wait.
          delayedMs={app === "locked" ? 1_500 : undefined}
          approve={approve}
          onReady={props.onReady}
          onClose={props.onClose}
        />
      )}
      {isShown && !hasState && <Cue isHeadless={isHeadless} found={found} open={open} />}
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

type CueProps = Pick<StageProps, "isHeadless" | "found" | "open">;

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

import { Blockie } from "@cropskit/ui";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Glyph } from "@/components/brand/glyph";

type Step = {
  id: "impersonate" | "transact" | "verify";
  label: string;
  title: string;
  summary: ReactNode;
  /** What the app says of itself at this step. */
  status: string;
};

const STEPS: readonly [Step, Step, Step] = [
  {
    id: "impersonate",
    label: "Impersonate",
    title: "Impersonate any address",
    summary: <code>cropskit dev impersonate</code>,
    status: "Ready · no key needed",
  },
  {
    id: "transact",
    label: "Transact",
    title: "Send a real transaction",
    summary: <code>devWallet · 0 popups</code>,
    status: "Sent · 0 popups",
  },
  {
    id: "verify",
    label: "Verify",
    title: "Verify what changed",
    summary: "Account and contract both updated",
    status: "Confirmed · 0 popups",
  },
];
const [FIRST, , OUTCOME] = STEPS;
const following = (step: Step): Step => STEPS[STEPS.indexOf(step) + 1] ?? OUTCOME;

const DWELL_MS = 3200;
/** How much of the panes has to be in view for the loop to play. */
const IN_VIEW = 0.35;

/** Plays the loop once it is in view, up to the outcome. Until then, and with reduced motion, it shows that. */
function useLoop() {
  const stage = useRef<HTMLDivElement>(null);
  const hasStarted = useRef(false);
  const [{ step, isPlaying }, setPlayback] = useState({ step: OUTCOME, isPlaying: false });
  const [isInView, setIsInView] = useState(false);
  const isLive = isPlaying && isInView;

  useEffect(() => {
    if (!stage.current) return undefined;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const observer = new IntersectionObserver(
      ([entry]) => {
        // Not `isIntersecting`, which is true from the first pixel.
        const isVisible = (entry?.intersectionRatio ?? 0) >= IN_VIEW;
        setIsInView(isVisible);
        if (!isVisible || hasStarted.current || reduced.matches) return;
        hasStarted.current = true;
        setPlayback({ step: FIRST, isPlaying: true });
      },
      { threshold: IN_VIEW },
    );
    const pause = () => {
      if (reduced.matches) setPlayback((current) => ({ ...current, isPlaying: false }));
    };
    observer.observe(stage.current);
    reduced.addEventListener("change", pause);
    return () => {
      observer.disconnect();
      reduced.removeEventListener("change", pause);
    };
  }, []);

  useEffect(() => {
    if (!isLive) return undefined;
    const next = following(step);
    const timer = window.setTimeout(
      () => setPlayback({ step: next, isPlaying: next !== OUTCOME }),
      DWELL_MS,
    );
    return () => window.clearTimeout(timer);
  }, [isLive, step]);

  return {
    stage,
    step,
    isPlaying,
    select: (next: Step): void => {
      hasStarted.current = true;
      setPlayback({ step: next, isPlaying: false });
    },
    toggle: (): void => {
      hasStarted.current = true;
      setPlayback({ step: !isPlaying && step === OUTCOME ? FIRST : step, isPlaying: !isPlaying });
    },
  };
}

export function WholeLoop(): ReactNode {
  const { stage, step, isPlaying, select, toggle } = useLoop();
  return (
    <section className="seam loop" aria-labelledby="whole-loop">
      <div className="grid gap-x-16 gap-y-5 px-4 pt-16 pb-10 sm:px-8 lg:grid-cols-2 lg:items-end lg:pt-20">
        <h2
          id="whole-loop"
          className="max-w-[17ch] text-4xl font-semibold tracking-[-0.035em] text-balance sm:text-5xl"
        >
          Test the whole app loop, not just the wallet.
        </h2>
        <div>
          <p className="max-w-[50ch] text-fd-muted-foreground text-pretty">
            Your coding agent can act as any address on Anvil or Hardhat, send a real transaction
            through your UI, and check that the contract and the app agree.
          </p>
          <p className="loop-links mt-3">
            <Link to="/docs/$" params={{ _splat: "guides/test-wallet-flows" }}>
              Test wallet flows
            </Link>
            <Link to="/docs/$" params={{ _splat: "reference/dev" }}>
              Dev Wallet reference
            </Link>
          </p>
        </div>
      </div>
      <div ref={stage} className="loop-stage">
        <div className="loop-pane">
          <div className="loop-head">
            <h3>Your agent</h3>
            <button
              type="button"
              aria-label={isPlaying ? "Pause the loop" : "Play the loop"}
              onClick={toggle}
            >
              <Glyph name={isPlaying ? "pause" : "play"} className="size-4" />
            </button>
          </div>
          <ol aria-label="Loop steps" className="loop-steps">
            {STEPS.map((each, i) => (
              <li key={each.id}>
                <button
                  type="button"
                  aria-current={each === step ? "step" : undefined}
                  onClick={() => select(each)}
                >
                  <span className="loop-number">{i + 1}</span>
                  <span>
                    <strong>{each.title}</strong>
                    <span className="loop-summary">{each.summary}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
        <VaultApp step={step} />
      </div>
    </section>
  );
}

const ACCOUNT = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
/** Half an ETH each, of the 10 that the account starts with. The last three are the deposit. */
const CELLS = Array.from({ length: 20 }, (_, i) => i);
const FIRST_DEPOSITED = 17;

/**
 * An app under test. A picture of one: nothing in it takes a click. Each step colors the one thing in
 * it that the step is about.
 */
function VaultApp({ step: { id, label, status } }: { step: Step }): ReactNode {
  const isMoved = id === "verify";
  return (
    <div className="loop-pane loop-app" role="group" aria-label={`Example app, ${label} step`}>
      <div className="loop-head">
        <h3>Your app</h3>
      </div>
      <div className="loop-canvas">
        <div className="loop-vault" data-step={id}>
          <div className="loop-vault-head">
            <strong>Vault</strong>
            <span className="loop-vault-account">
              <Blockie address={ACCOUNT} />
              0xd8dA…6045
            </span>
          </div>
          <dl className="loop-vault-figures">
            <Amount label="Your balance" before="10.00" after="8.50" isMoved={isMoved} />
            <Amount label="In the contract" before="0.00" after="1.50" isMoved={isMoved} />
          </dl>
          <div className="loop-vault-cells" aria-hidden="true">
            {CELLS.map((cell) => (
              <i key={cell} data-deposited={isMoved && cell >= FIRST_DEPOSITED} />
            ))}
          </div>
          <div className="loop-vault-action">Deposit 1.5 ETH</div>
          <p className="loop-vault-status">{status}</p>
        </div>
      </div>
    </div>
  );
}

type AmountProps = { label: string; before: string; after: string; isMoved: boolean };

function Amount({ label, before, after, isMoved }: AmountProps): ReactNode {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {isMoved && <span>{before} → </span>}
        <strong>
          {isMoved ? after : before} <small>ETH</small>
        </strong>
      </dd>
    </div>
  );
}

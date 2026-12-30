import { Blockie } from "@cropskit/ui";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Glyph } from "@/components/brand/glyph";
import { ACCOUNT, RECEIPT, short, STEPS } from "./loop-steps";

const LAST = STEPS.length - 1;

/** Steps through the loop while it is in view. Until then, and with reduced motion, it shows the end. */
function useLoop() {
  const stage = useRef<HTMLDivElement>(null);
  const hasStarted = useRef(false);
  const [{ step, isPlaying }, setPlayback] = useState({ step: LAST, isPlaying: false });
  const [isInView, setIsInView] = useState(false);
  const isLive = isPlaying && isInView;

  useEffect(() => {
    if (!stage.current) return undefined;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const observer = new IntersectionObserver(
      ([entry]) => {
        const isVisible = entry?.isIntersecting ?? false;
        setIsInView(isVisible);
        if (!isVisible || hasStarted.current || reduced.matches) return;
        hasStarted.current = true;
        setPlayback({ step: 0, isPlaying: true });
      },
      { threshold: 0.35 },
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
    const timer = window.setTimeout(
      () => setPlayback({ step: (step + 1) % STEPS.length, isPlaying: true }),
      STEPS[step]?.ms,
    );
    return () => window.clearTimeout(timer);
  }, [isLive, step]);

  return {
    stage,
    step,
    isPlaying,
    isLive,
    select: (next: number): void => {
      hasStarted.current = true;
      setPlayback({ step: next, isPlaying: false });
    },
    toggle: (): void => {
      hasStarted.current = true;
      setPlayback({ step: !isPlaying && step === LAST ? 0 : step, isPlaying: !isPlaying });
    },
  };
}

export function WholeLoop(): ReactNode {
  const { stage, step, isPlaying, isLive, select, toggle } = useLoop();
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
          <p className="max-w-[54ch] text-fd-muted-foreground text-pretty">
            Your coding agent can impersonate any address on Anvil or Hardhat, send a real
            transaction through your UI with no extension popup, and check that balances and
            contract state moved.
          </p>
          <p className="home-links mt-3">
            <Link to="/docs/$" params={{ _splat: "guides/test-wallet-flows" }}>
              Test wallet flows
            </Link>
            <Link to="/docs/$" params={{ _splat: "reference/dev" }}>
              Dev Wallet reference
            </Link>
          </p>
        </div>
      </div>
      <div className="loop-controls">
        <ol aria-label="Steps of the loop">
          {STEPS.map(({ name, ms }, i) => (
            <li key={name}>
              <button
                type="button"
                aria-current={i === step ? "step" : undefined}
                onClick={() => select(i)}
              >
                <span aria-hidden="true">{i + 1}</span>
                {name}
                {i === step && isLive && (
                  <i className="loop-progress" style={{ animationDuration: `${ms}ms` }} />
                )}
              </button>
            </li>
          ))}
        </ol>
        <button
          type="button"
          className="loop-toggle"
          aria-label={isPlaying ? "Pause the loop" : "Play the loop"}
          onClick={toggle}
        >
          <Glyph name={isPlaying ? "pause" : "play"} className="size-4" />
        </button>
      </div>
      <div ref={stage} className="loop-stage" data-step={step}>
        <Trace step={step} />
        <VaultApp step={step} />
      </div>
    </section>
  );
}

function Trace({ step }: { step: number }): ReactNode {
  return (
    <div className="loop-pane">
      <h3>
        Your agent <span>Anvil :8545</span>
      </h3>
      <ol className="loop-trace">
        {STEPS.map(({ name, title, source, lines }, i) => (
          <li key={name} data-status={i === step ? "now" : i < step ? "done" : "next"}>
            <h4>
              {title} <span>{source}</span>
            </h4>
            <div className="loop-lines">
              {lines.map(({ kind, text }, line) => (
                // A command may print the same line as the one before it.
                // oxlint-disable-next-line react/no-array-index-key -- the lines never change.
                <code key={line} data-kind={kind}>
                  {text}
                </code>
              ))}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Half an ETH each, so that the deposit is three of the account's twenty. */
const CELLS = Array.from({ length: 20 }, (_, i) => i);
const DEPOSITED_CELLS = 3;

/** An app under test, at each step of the loop. A picture of one: nothing in it takes a click. */
function VaultApp({ step }: { step: number }): ReactNode {
  const isConnected = step > 0;
  const isPending = step === 2;
  const isDone = step === LAST;
  return (
    <div className="loop-pane loop-app">
      <h3>
        Your app <span>localhost:5173</span>
      </h3>
      <div className="loop-canvas">
        <div className="vault">
          <div className="vault-head">
            <strong>Vault</strong>
            {isConnected ? (
              <span className="vault-account">
                <Blockie address={ACCOUNT} />
                {short(ACCOUNT)}
              </span>
            ) : (
              <span className="vault-account" data-disconnected>
                Connect wallet
              </span>
            )}
          </div>
          <dl className="vault-figures">
            <Amount label="Your balance" before="10.00" after="8.50" isMoved={isDone}>
              {!isConnected && "Not connected"}
            </Amount>
            <Amount label="In the contract" before="0.00" after="1.50" isMoved={isDone} />
          </dl>
          <div className="vault-cells" data-connected={isConnected} aria-hidden="true">
            {CELLS.map((cell) => (
              <i key={cell} data-deposited={isDone && cell >= CELLS.length - DEPOSITED_CELLS} />
            ))}
          </div>
          <div className="vault-action" data-ready={isConnected && !isPending}>
            {isPending ? "Depositing 1.5 ETH" : "Deposit 1.5 ETH"}
          </div>
          <dl className="vault-receipt">
            <div>
              <dt>Transaction</dt>
              <dd>{step >= 2 ? RECEIPT.transaction : "None yet"}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd data-confirmed={isDone}>
                {isDone && `Confirmed in block ${RECEIPT.block}`}
                {isPending && "Waiting for the receipt"}
                {step < 2 && (isConnected ? "Ready" : "Waiting for a wallet")}
              </dd>
            </div>
            <div>
              <dt>Extension popups</dt>
              <dd>0</dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}

type AmountProps = {
  label: string;
  before: string;
  after: string;
  isMoved: boolean;
  /** What to show in place of an amount. */
  children?: ReactNode;
};

function Amount({ label, before, after, isMoved, children }: AmountProps): ReactNode {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {children || (
          <>
            {isMoved && <span className="vault-before">{before} → </span>}
            <span key={String(isMoved)} className="vault-now">
              {isMoved ? after : before} <small>ETH</small>
            </span>
          </>
        )}
      </dd>
    </div>
  );
}

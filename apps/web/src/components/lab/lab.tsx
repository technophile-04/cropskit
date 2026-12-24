import "@/components/playground/playground.css";
import "./lab.css";
import { ClientOnly } from "@tanstack/react-router";
import { lazy, type ReactNode, Suspense, useRef, useState, useSyncExternalStore } from "react";
import { Glyph } from "@/components/brand/glyph";
import { Choice } from "@/components/choice";
import { FIRST_LOOK, variablesOf } from "@/components/playground/themes";
import { usePageScheme } from "@/components/playground/use-page-scheme";
import { createRecorder, type Moment } from "./recorder";
import { type Check, type Scenario, type ScenarioId, SCENARIOS } from "./scenarios";

const LabRun = lazy(() => import("./lab-run"));

/** Picks a scenario, plays it, and shows what the page did. */
export function Lab(): ReactNode {
  const [run, setRun] = useState<{ id: ScenarioId; count: number }>({ id: "hung", count: 0 });
  return (
    <section aria-label="Scenarios">
      <div className="seam" />
      <div className="lab">
        <div className="lab-list">
          <Choice
            label="Scenario"
            kind="list"
            options={SCENARIOS}
            value={run.id}
            onChange={(id) => setRun({ id, count: run.count + 1 })}
          />
        </div>
        <Run key={run.count} id={run.id} onAgain={() => setRun({ ...run, count: run.count + 1 })} />
      </div>
    </section>
  );
}

const NOTHING: readonly Moment[] = [];

function Run({ id, onAgain }: { id: ScenarioId; onAgain: () => void }): ReactNode {
  const scheme = usePageScheme();
  const portal = useRef<HTMLDivElement>(null);
  const [recorder] = useState(createRecorder);
  const moments = useSyncExternalStore(recorder.subscribe, recorder.moments, () => NOTHING);
  return (
    <>
      <div className={`pg-stage lab-stage ${scheme}`} style={variablesOf(FIRST_LOOK, scheme)}>
        <ClientOnly>
          <Suspense>
            <LabRun id={id} recorder={recorder} portal={portal} />
          </Suspense>
        </ClientOnly>
        <div ref={portal} />
      </div>
      <Report scenario={SCENARIOS[id]} moments={moments} onAgain={onAgain} />
    </>
  );
}

type ReportProps = { scenario: Scenario; moments: readonly Moment[]; onAgain: () => void };

function Report({ scenario, moments, onAgain }: ReportProps): ReactNode {
  const isDone = moments.at(-1)?.isDone ?? false;
  const passed = scenario.checks.filter(({ holds }) => holds(moments)).length;
  const total = scenario.checks.length;
  return (
    <div className="lab-report">
      <h2>{scenario.name}</h2>
      <p>
        <code>{scenario.wallet}()</code>
      </p>
      <p>{scenario.problem}</p>
      <ul className="lab-checks">
        {scenario.checks.map((check) => (
          <CheckLine key={check.label} check={check} moments={moments} isDone={isDone} />
        ))}
      </ul>
      <p role="status" className="sr-only">
        {isDone && `${passed} of ${total} checks passed`}
      </p>
      <Trace moments={moments} />
      <button type="button" className="lab-again" onClick={onAgain}>
        <Glyph name="play" className="size-4" />
        Run again
      </button>
    </div>
  );
}

type CheckLineProps = { check: Check; moments: readonly Moment[]; isDone: boolean };

function CheckLine({ check, moments, isDone }: CheckLineProps): ReactNode {
  const holds = check.holds(moments);
  const outcome = holds ? "passed" : isDone ? "failed" : "waiting";
  return (
    <li data-outcome={outcome}>
      <span className="lab-tick" aria-hidden="true">
        {outcome !== "waiting" && <Glyph name={holds ? "check" : "cross"} className="size-4" />}
      </span>
      {check.label}
      <span className="sr-only">, {outcome}</span>
    </li>
  );
}

const seconds = (ms: number): string => (ms / 1_000).toFixed(2);

function detailOf({ error, isDelayed, offersNetwork, sessions, wallets }: Moment): string {
  if (error !== undefined) return error;
  if (isDelayed) return "delayed";
  if (offersNetwork) return "can switch";
  if (sessions > 0) return `${sessions} open`;
  return wallets > 0 ? `${wallets} listed` : "";
}

/** The same attributes that a Playwright test would wait for. */
function Trace({ moments }: { moments: readonly Moment[] }): ReactNode {
  const rows = moments.map((moment) => ({
    at: moment.at,
    text: [moment.button, moment.view, detailOf(moment)] as const,
  }));
  // Not every change is one that the table has a column for.
  const shown = rows.filter(({ text }, index) => rows[index - 1]?.text.join() !== text.join());
  return (
    <div className="lab-trace">
      <table>
        <thead>
          <tr>
            <th scope="col">s</th>
            <th scope="col">Button</th>
            <th scope="col">View</th>
            <th scope="col">Detail</th>
          </tr>
        </thead>
        <tbody>
          {shown.map(({ at, text: [button, view, detail] }) => (
            <tr key={at}>
              <td>{seconds(at)}</td>
              <td>{button}</td>
              <td>{view}</td>
              <td>{detail}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

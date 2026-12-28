import { Link } from "@tanstack/react-router";
import { type ReactNode, useRef, useState } from "react";
import { Choice } from "@/components/choice";
import { DemoStage } from "@/components/demo-stage";
import { FAILURE_APPS, FAILURE_NAMES, type FailureId } from "@/lib/sandbox/failure-apps";
import { Sandbox } from "@/lib/sandbox/sandbox";
import { FailureApp } from "./failure-app";

const NOTES: Record<FailureId, string> = {
  hung: "The last-used Wallet never says whether it knows the site. The button waits 3 seconds, then lets the user choose.",
  locked:
    "Choose the Wallet, and its unlock prompt stays open. After 4 seconds the panel says where to look.",
  rejecting:
    "Choose the Wallet, and the user declines. The panel offers another try with the same Wallet.",
  wrongChain:
    "Choose the Wallet, and it connects on chain 999999. The notice asks for a network that the app has.",
  delayed:
    "The extension announces itself after 1.5 seconds. Until then the panel has no Wallet to list.",
};

/** An app that connects to one failure preset at a time. */
export default function FailurePresets(): ReactNode {
  const stage = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState<{ id: FailureId; count: number }>({ id: "hung", count: 0 });
  const start = (id: FailureId): void => setRun({ id, count: run.count + 1 });
  return (
    <DemoStage
      ref={stage}
      controls={
        <>
          <Choice label="Failure preset" options={FAILURE_NAMES} value={run.id} onChange={start} />
          <button type="button" onClick={() => start(run.id)}>
            Start over
          </button>
        </>
      }
      note={NOTES[run.id]}
      footer={
        <>
          The <Link to="/lab">Lab</Link> plays these by itself and checks each step.
        </>
      }
    >
      <Sandbox key={run.count} create={FAILURE_APPS[run.id]}>
        {() => <FailureApp portal={stage} />}
      </Sandbox>
    </DemoStage>
  );
}

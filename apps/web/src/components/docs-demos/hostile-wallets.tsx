import { Link } from "@tanstack/react-router";
import { type ReactNode, useRef, useState } from "react";
import { Choice } from "@/components/choice";
import { DemoStage } from "@/components/demo-stage";
import { HOSTILE_APPS, HOSTILE_NAMES, type HostileId } from "@/lib/sandbox/hostile-apps";
import { Sandbox } from "@/lib/sandbox/sandbox";
import { HostileApp } from "./hostile-app";

const NOTES: Record<HostileId, string> = {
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

/** An app that one Hostile Wallet at a time tries to break. */
export default function HostileWallets(): ReactNode {
  const stage = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState<{ id: HostileId; count: number }>({ id: "hung", count: 0 });
  const start = (id: HostileId): void => setRun({ id, count: run.count + 1 });
  return (
    <DemoStage
      ref={stage}
      controls={
        <>
          <Choice label="Hostile Wallet" options={HOSTILE_NAMES} value={run.id} onChange={start} />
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
      <Sandbox key={run.count} create={HOSTILE_APPS[run.id]}>
        {() => <HostileApp portal={stage} />}
      </Sandbox>
    </DemoStage>
  );
}

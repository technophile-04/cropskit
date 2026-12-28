import { type ReactNode, useRef, useState } from "react";
import { Choice } from "@/components/choice";
import { DemoStage, Readout } from "@/components/demo-stage";
import { CONTRACT, surfacesIn } from "@/lib/sandbox/dom-contract";
import { FAILURE_APPS, FAILURE_NAMES, type FailureId } from "@/lib/sandbox/failure-apps";
import { Sandbox } from "@/lib/sandbox/sandbox";
import { useStage } from "@/lib/sandbox/use-slot";
import { FailureApp } from "./failure-app";

/** What a spec can select while a failure preset has its way. */
export default function DomInspector(): ReactNode {
  const stage = useRef<HTMLDivElement>(null);
  const [id, setId] = useState<FailureId>("rejecting");
  const selectors = useStage(stage, surfacesIn, CONTRACT);
  return (
    <DemoStage
      ref={stage}
      controls={
        <Choice label="Failure preset" options={FAILURE_NAMES} value={id} onChange={setId} />
      }
      output={<Readout label="Selectors that match right now">{selectors ?? ""}</Readout>}
      note="Choose the Wallet, and watch the attributes. The panel has the same ones as the dialog that the spec opens."
    >
      <Sandbox key={id} create={FAILURE_APPS[id]}>
        {() => <FailureApp portal={stage} />}
      </Sandbox>
    </DemoStage>
  );
}

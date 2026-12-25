import { type ReactNode, useRef, useState } from "react";
import { Choice } from "@/components/choice";
import { DemoStage, Readout } from "@/components/demo-stage";
import { CONTRACT, surfacesIn } from "@/lib/sandbox/dom-contract";
import { HOSTILE_APPS, HOSTILE_NAMES, type HostileId } from "@/lib/sandbox/hostile-apps";
import { Sandbox } from "@/lib/sandbox/sandbox";
import { useStage } from "@/lib/sandbox/use-slot";
import { HostileApp } from "./hostile-app";

/** What a spec can select while a Hostile Wallet has its way. */
export default function DomInspector(): ReactNode {
  const stage = useRef<HTMLDivElement>(null);
  const [id, setId] = useState<HostileId>("rejecting");
  const selectors = useStage(stage, surfacesIn, CONTRACT);
  return (
    <DemoStage
      ref={stage}
      controls={
        <Choice label="Hostile Wallet" options={HOSTILE_NAMES} value={id} onChange={setId} />
      }
      output={<Readout label="Selectors that match right now">{selectors ?? ""}</Readout>}
      note="Choose the Wallet, and watch the attributes. The panel has the same ones as the dialog that the spec opens."
    >
      <Sandbox key={id} create={HOSTILE_APPS[id]}>
        {() => <HostileApp portal={stage} />}
      </Sandbox>
    </DemoStage>
  );
}

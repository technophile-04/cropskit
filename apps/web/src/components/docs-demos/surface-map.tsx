import "@cropskit/ui/styles.css";
import { useConnectDialog } from "@cropskit/react";
import { ConnectButton, NetworkSwitcher } from "@cropskit/ui";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { Choice } from "@/components/choice";
import { DemoStage, Readout } from "@/components/demo-stage";
import { WalletPanels } from "@/components/wallet-panels";
import { demoApp } from "@/lib/sandbox/demo-app";
import { CONTRACT, type SlotName, SLOTS, surfacesIn } from "@/lib/sandbox/dom-contract";
import { Sandbox } from "@/lib/sandbox/sandbox";
import { ScanButton } from "@/lib/sandbox/scan-button";
import { useStage } from "@/lib/sandbox/use-slot";

const selectorOf = (slot: SlotName): string => `[data-slot="${slot}"]`;

/** The slots that are somewhere in the app, in the order of the reference. */
const slotsIn = (root: HTMLElement): string =>
  SLOTS.filter((slot) => root.querySelector(selectorOf(slot))).join(" ");

/** Shows where a slot is, on an app that a reader can take to any view. */
export default function SurfaceMap(): ReactNode {
  const stage = useRef<HTMLDivElement>(null);
  const [slot, setSlot] = useState<SlotName>("wallet-option");
  const present = new Set((useStage(stage, slotsIn) ?? "").split(" "));
  const surfaces = useStage(stage, surfacesIn, CONTRACT);
  useOutline(stage, selectorOf(slot));
  const options = SLOTS.filter((name) => present.has(name)).map((name) => [name, { name }]);
  return (
    <DemoStage
      ref={stage}
      controls={
        <Choice
          label="data-slot"
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `Object.fromEntries` forgets the keys.
          options={Object.fromEntries(options) as Record<SlotName, { name: string }>}
          value={slot}
          onChange={setSlot}
        />
      }
      output={<Readout label="Surfaces and their state">{surfaces ?? ""}</Readout>}
      note={
        present.has(slot)
          ? "Each part with this slot has a dashed outline. Use the app to reach the slots of its other views."
          : `Nothing in this view has the slot ${slot}. Pick another one, or go back.`
      }
    >
      <Sandbox create={demoApp}>
        {({ scan }) => (
          <>
            <App portal={stage} />
            <ScanButton stage={stage} onScan={scan}>
              Simulate phone scan
            </ScanButton>
          </>
        )}
      </Sandbox>
    </DemoStage>
  );
}

function App({ portal }: { portal: RefObject<HTMLElement | null> }): ReactNode {
  const dialog = useConnectDialog();
  return (
    <>
      <ConnectButton portalContainer={portal} />
      <WalletPanels dialog={dialog} />
      <NetworkSwitcher />
    </>
  );
}

/** Marks what matches, now and after each change. The kit renders these, so no prop can. */
function useOutline(root: RefObject<HTMLElement | null>, selector: string): void {
  useEffect(() => {
    const stage = root.current;
    if (!stage) return undefined;
    const clear = (): void => {
      for (const element of stage.querySelectorAll("[data-outlined]"))
        element.removeAttribute("data-outlined");
    };
    const mark = (): void => {
      clear();
      for (const element of stage.querySelectorAll(selector))
        element.setAttribute("data-outlined", "");
    };
    mark();
    const observer = new MutationObserver(mark);
    observer.observe(stage, { subtree: true, childList: true });
    return () => {
      observer.disconnect();
      clear();
    };
  }, [root, selector]);
}

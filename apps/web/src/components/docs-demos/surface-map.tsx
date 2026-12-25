import "@cropskit/ui/styles.css";
import { ConnectButton } from "@cropskit/ui";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { Choice } from "@/components/choice";
import { DemoStage, Readout } from "@/components/demo-stage";
import { WalletApp } from "@/components/wallet-panels";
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
  const picker = useRef<HTMLDivElement>(null);
  const slots = useStage(stage, slotsIn) ?? "";
  const present = new Set(slots.split(" "));
  const surfaces = useStage(stage, surfacesIn, CONTRACT);
  useOutline(stage, selectorOf(slot));
  useChosenInView(picker, slots);
  const options = SLOTS.filter((name) => present.has(name)).map((name) => [name, { name }]);
  return (
    <DemoStage
      ref={stage}
      controls={
        <div ref={picker} className="preview-strip">
          <Choice
            label="data-slot"
            options={Object.fromEntries(options)}
            value={slot}
            onChange={setSlot}
          />
        </div>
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
            <ConnectButton resolveEns portalContainer={stage} />
            <WalletApp resolveEns />
            <ScanButton stage={stage} onScan={scan}>
              Simulate phone scan
            </ScanButton>
          </>
        )}
      </Sandbox>
    </DemoStage>
  );
}

/** On a phone the slots are one row that scrolls. Keeps the chosen one in it, and the page in place. */
function useChosenInView(picker: RefObject<HTMLElement | null>, slots: string): void {
  useEffect(() => {
    const chosen = picker.current?.querySelector<HTMLElement>("label:has(:checked)");
    const row = chosen?.parentElement;
    if (chosen && row)
      row.scrollLeft =
        chosen.offsetLeft - row.offsetLeft - (row.clientWidth - chosen.offsetWidth) / 2;
  }, [picker, slots]);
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

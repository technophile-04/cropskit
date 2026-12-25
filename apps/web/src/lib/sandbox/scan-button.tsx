import type { ReactNode, RefObject } from "react";
import { createPortal } from "react-dom";
import { useSlot } from "./use-slot";

/** Below a pairing code of the kit. */
export const KIT_CODE =
  ':is([data-slot="connect-modal"], [data-slot="connect-panel"])[data-view="qr"] [data-slot="exits"]';

type ScanButtonProps = {
  /** The element that has the app and its dialogs inside. */
  stage: RefObject<HTMLElement | null>;
  /** Where the button goes, next to any code that shows. */
  selector?: string;
  onScan: () => void;
  children: ReactNode;
};

/** Stands in for a phone, which a page cannot bring along. */
export function ScanButton(props: ScanButtonProps): ReactNode {
  const { stage, selector = KIT_CODE, onScan, children } = props;
  const exits = useSlot(stage, selector);
  return (
    exits &&
    createPortal(
      <button type="button" data-slot="demo-scan" data-primary="" onClick={onScan}>
        {children}
      </button>,
      exits,
    )
  );
}

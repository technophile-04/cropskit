import { type ReactNode, useEffect, useState } from "react";
import { Icon } from "./icon.tsx";

type Props = {
  slot: string;
  text: string;
  /** What screen readers hear once it worked. */
  announcement: string;
  /** The browser refused, so show the text for copying by hand. */
  onRefused?: (() => void) | undefined;
  children: ReactNode;
};

/** Copies `text`. Its icon turns into a check for a moment. */
export function CopyButton({ slot, text, announcement, onRefused, children }: Props): ReactNode {
  const [outcome, setOutcome] = useState<"copied" | "failed">();
  useEffect(() => {
    if (!outcome) return undefined;
    const timer = setTimeout(() => setOutcome(undefined), 1_500);
    return () => clearTimeout(timer);
  }, [outcome]);

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setOutcome("copied");
    } catch {
      setOutcome("failed");
      onRefused?.();
    }
  };
  return (
    <>
      <button type="button" data-slot={slot} data-outcome={outcome} onClick={() => void copy()}>
        {children}
        <span data-slot="copy-icon">
          <Icon name="copy" />
          <Icon name="check" />
        </span>
      </button>
      <span role="status" data-visually-hidden="">
        {outcome === "copied" && announcement}
        {outcome === "failed" && "Your browser did not allow copying"}
      </span>
    </>
  );
}

import { type ReactNode, useEffect, useState } from "react";
import { Icon } from "./icon.tsx";

type Props = {
  slot: string;
  /** `undefined` while there is nothing to copy yet. */
  text: string | undefined;
  /** What screen readers hear once it worked. */
  announcement: string;
  /** The browser refused, so show the text for copying by hand. Without it, the button says so. */
  onRefused?: (() => void) | undefined;
  children: ReactNode;
};

/** Copies `text`. Its icon turns into a check for a moment. */
export function CopyButton({ slot, text, announcement, onRefused, children }: Props): ReactNode {
  /** A new object for each click, so that the last one decides how long it shows. */
  const [result, setResult] = useState<{ outcome: "copied" | "failed" }>();
  useEffect(() => {
    if (!result) return undefined;
    const timer = setTimeout(() => setResult(undefined), 1_500);
    return () => clearTimeout(timer);
  }, [result]);
  const outcome = result?.outcome;

  const copy = async (): Promise<void> => {
    if (text === undefined) return;
    try {
      await navigator.clipboard.writeText(text);
      setResult({ outcome: "copied" });
    } catch {
      setResult({ outcome: "failed" });
      onRefused?.();
    }
  };
  return (
    <>
      <button
        type="button"
        disabled={text === undefined}
        data-slot={slot}
        data-outcome={outcome}
        onClick={() => void copy()}
      >
        {outcome === "failed" && !onRefused ? "Couldn’t copy" : children}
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

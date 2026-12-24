import { useEffect, useState } from "react";

/** Copies text, and says for a moment how that went. */
export function useCopy() {
  /** A new object for each click, so that the last one decides how long it shows. */
  const [result, setResult] = useState<{ outcome: "copied" | "failed" }>();
  useEffect(() => {
    if (!result) return undefined;
    const timer = setTimeout(() => setResult(undefined), 1_800);
    return () => clearTimeout(timer);
  }, [result]);
  const copy = async (text: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setResult({ outcome: "copied" });
    } catch {
      setResult({ outcome: "failed" });
    }
  };
  return { outcome: result?.outcome, copy };
}

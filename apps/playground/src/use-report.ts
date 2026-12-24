import { useEffect, useState } from "react";
import type { Report } from "./scenarios.ts";

/** What the demo app last said about itself. `demoWindow` finds the window that it runs in. */
export function useReport(demoWindow: () => Window | null | undefined): Report | undefined {
  const [report, setReport] = useState<Report>();
  useEffect(() => {
    const onMessage = ({ origin, source, data }: MessageEvent<Report>): void => {
      if (origin === location.origin && source === demoWindow()) setReport(data);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [demoWindow]);
  return report;
}

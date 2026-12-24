import type { ReactNode } from "react";
import { useReport } from "../use-report.ts";

const thisWindow = (): Window => window;

/** Leads back to the lab, which is not around this page when it runs on the user's own wallets. */
export function RealWalletsBar({ scheme }: { scheme: string }): ReactNode {
  const report = useReport(thisWindow);
  return (
    <nav className="real-bar" aria-label="Bug Lab">
      <a href={`/?theme=${scheme}`}>← Bug Lab</a>
      <span>
        Pre-intent requests: <output>{report?.requests ?? "…"}</output>
      </span>
    </nav>
  );
}

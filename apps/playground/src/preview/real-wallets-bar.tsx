import type { ReactNode } from "react";
import { Counter } from "../counter.tsx";
import { useReport } from "../use-report.ts";

const thisWindow = (): Window => window;

/** Leads back to the demo, which is not around this page when it runs on the user's own wallets. */
export function RealWalletsBar({ scheme }: { scheme: string }): ReactNode {
  return (
    <nav className="real-bar" aria-label="Demo">
      <a href={`/?theme=${scheme}`}>← Back to the demo</a>
      <strong>Live: your own wallets and real funds</strong>
      <Counter report={useReport(thisWindow)} />
    </nav>
  );
}

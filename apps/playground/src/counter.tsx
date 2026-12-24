import type { ReactNode } from "react";
import type { Report } from "./scenarios.ts";

const requests = (count: number): string => (count === 1 ? "1 request" : `${count} requests`);

/** What left the page, in one sentence. */
function describe({ before, since, isReturning }: Report): string {
  if (isReturning && before > 0)
    return `Welcome back. ${requests(before)} left this page to look up the account you connected.`;
  if (since === undefined && before === 0) return "Nothing has left this page.";
  const first = `${requests(before)} left this page before your first click.`;
  return since ? `${first} ${requests(since)} since.` : first;
}

/** Says nothing until the page has counted, and keeps its place meanwhile. */
export function Counter({ report }: { report: Report | undefined }): ReactNode {
  const isQuiet = report && (report.before === 0 || report.isReturning);
  return (
    <p className="counter" data-ok={isQuiet}>
      {report && describe(report)}
    </p>
  );
}

/** The numbers of `pnpm bench`, for the Benchmarks guide. */
import results from "../../../../benchmarks/results.json";

const KITS = [
  { app: "cropskit", name: "cropskit" },
  { app: "cropskit with WalletConnect", name: "cropskit with WalletConnect" },
  { app: "@rainbow-me/rainbowkit@2.2.11", name: "RainbowKit 2.2.11" },
  { app: "connectkit@1.9.2", name: "ConnectKit 1.9.2" },
  { app: "@reown/appkit@2.0.0", name: "AppKit 2.0.0" },
] as const;

const kilobytes = (bytes: number): string => `${(bytes / 1_000).toFixed(1)} kB`;

const HEADINGS = ["", "Runs on", "JS on load", "JS in total", "CSS", "Idle requests", "Packages"];

const ROWS = KITS.map(({ app, name }) => {
  const { kitOnly, idle, nodeModules } = results.apps[app];
  return [
    name,
    kitOnly.baseline,
    kilobytes(kitOnly.jsLoaded),
    kilobytes(kitOnly.jsTotal),
    kilobytes(kitOnly.cssLoaded),
    String(idle.requests),
    String(nodeModules.packages),
  ];
});

export const benchmarks = { date: results.date, headings: HEADINGS, rows: ROWS };

const line = (cells: readonly string[]): string => `| ${cells.join(" | ")} |`;

/** The same table for the Markdown version of the page. */
export function benchmarksAsMarkdown(): string {
  return [
    `Measured on ${results.date}.`,
    "",
    line(HEADINGS),
    line(HEADINGS.map(() => "---")),
    ...ROWS.map(line),
  ].join("\n");
}

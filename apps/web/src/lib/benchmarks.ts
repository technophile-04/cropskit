import results from "../../../../benchmarks/results.json";

const { apps } = results;
const rainbow = apps["@rainbow-me/rainbowkit@2.2.11"];
const connect = apps["connectkit@1.9.2"];
const reown = apps["@reown/appkit@2.0.0"];

const prebuilt = "Includes Base UI dialogs, popovers and focus management.";
const hooks = "Headless hooks (@cropskit/core + @cropskit/react) with a native <dialog>.";
const core = { name: "cropskit", note: prebuilt, ...apps.cropskit };
const mobile = {
  name: "cropskit + WalletConnect",
  note: prebuilt,
  ...apps["cropskit with WalletConnect"],
};
const headless = { name: "cropskit headless", note: hooks, ...apps["cropskit headless"] };
const headlessMobile = {
  name: "cropskit headless + WalletConnect",
  note: hooks,
  ...apps["cropskit headless with WalletConnect"],
};
const others = [
  { name: `RainbowKit ${rainbow.dependencies["@rainbow-me/rainbowkit"]}`, ...rainbow },
  { name: `ConnectKit ${connect.dependencies.connectkit}`, ...connect },
  { name: `AppKit ${reown.dependencies["@reown/appkit"]}`, ...reown },
];

export const benchmarks = {
  date: results.date,
  idleSeconds: results.idleSeconds,
  core,
  mobile,
  headless,
  headlessMobile,
  others,
  kits: [core, mobile, headless, headlessMobile, ...others],
};

export const kilobytes = (bytes: number): string => `${(bytes / 1000).toFixed(1)} kB`;

export type Kit = (typeof benchmarks.kits)[number] & { note?: string };

export const metrics: readonly { label: string; value: (kit: Kit) => string }[] = [
  {
    label: "Initial JS",
    value: ({ kitOnly }) => `${kilobytes(kitOnly.jsLoaded)} (${kitOnly.jsLoaded} B)`,
  },
  { label: "Total JS including lazy chunks", value: ({ kitOnly }) => `${kitOnly.jsTotal} B` },
  { label: "Initial CSS", value: ({ kitOnly }) => `${kitOnly.cssLoaded} B` },
  { label: "Packages installed", value: ({ nodeModules }) => String(nodeModules.packages) },
  { label: "HTTP requests", value: ({ idle }) => `${idle.requests} requests` },
  { label: "WebSockets", value: ({ idle }) => String(idle.webSockets) },
];

const row = (cells: string[]) => `| ${cells.join(" | ")} |`;

export function benchmarksAsMarkdown(): string {
  const { date, idleSeconds, kits } = benchmarks;
  const columns = ["Kit", "Baseline", ...metrics.map(({ label }) => label), "Hosts"];
  return [
    `Measured on ${date}. Gzipped sizes added over each baseline, with ${idleSeconds} seconds of idle traffic.`,
    "",
    row(columns),
    row(columns.map(() => "---")),
    ...kits.map((kit) => {
      const hosts = Object.entries(kit.idle.hosts).map(([host, count]) => `${host} × ${count}`);
      return row([
        kit.name,
        kit.kitOnly.baseline,
        ...metrics.map(({ value }) => value(kit)),
        hosts.join(", ") || "None",
      ]);
    }),
  ].join("\n");
}

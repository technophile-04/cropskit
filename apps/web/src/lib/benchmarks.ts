import results from "../../../../benchmarks/results.json";

const { apps } = results;
const rainbow = apps["@rainbow-me/rainbowkit@2.2.11"];
const connect = apps["connectkit@1.9.2"];
const reown = apps["@reown/appkit@2.0.0"];

const core = { name: "cropskit", ...apps.cropskit };
const mobile = { name: "cropskit + WalletConnect", ...apps["cropskit with WalletConnect"] };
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
  others,
  kits: [core, mobile, ...others],
};

export const kilobytes = (bytes: number): string => `${(bytes / 1000).toFixed(1)} kB`;

export function benchmarksAsMarkdown(): string {
  const { date, idleSeconds, kits } = benchmarks;
  return [
    `Measured on ${date}. Gzipped sizes added over each baseline, with ${idleSeconds} seconds of idle traffic.`,
    "",
    "| Kit | Baseline | Initial JS | Total JS | CSS | Packages installed | HTTP | WebSockets | Hosts |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...kits.map(({ name, kitOnly, idle, nodeModules }) => {
      const hosts = Object.entries(idle.hosts).map(([host, count]) => `${host} × ${count}`);
      return `| ${name} | ${kitOnly.baseline} | ${kilobytes(kitOnly.jsLoaded)} (${kitOnly.jsLoaded} B) | ${kitOnly.jsTotal} B | ${kitOnly.cssLoaded} B | ${nodeModules.packages} | ${idle.requests} requests | ${idle.webSockets} | ${hosts.join(", ") || "None"} |`;
    }),
  ].join("\n");
}

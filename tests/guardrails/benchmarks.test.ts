import { expect, test } from "vite-plus/test";
import { benchmarksAsMarkdown } from "../../apps/web/src/lib/benchmarks.ts";
import results from "../../benchmarks/results.json";

const { apps } = results;
const setups = [
  ["cropskit", apps.cropskit],
  ["cropskit + WalletConnect", apps["cropskit with WalletConnect"]],
  ["cropskit headless", apps["cropskit headless"]],
  ["cropskit headless + WalletConnect", apps["cropskit headless with WalletConnect"]],
  ["RainbowKit 2.2.11", apps["@rainbow-me/rainbowkit@2.2.11"]],
  ["ConnectKit 1.9.2", apps["connectkit@1.9.2"]],
  ["AppKit 2.0.0", apps["@reown/appkit@2.0.0"]],
] as const;

test.each(setups)("Markdown attributes the measured bytes and idle traffic to %s", (name, app) => {
  const line = benchmarksAsMarkdown()
    .split("\n")
    .find((row) => row.startsWith(`| ${name} |`));
  expect(line).toBeDefined();
  const [, , baseline, initial, total, css, packages, http, sockets, hosts] =
    line?.split("|").map((cell) => cell.trim()) ?? [];
  expect(baseline).toBe(app.kitOnly.baseline);
  expect(initial).toContain(`(${app.kitOnly.jsLoaded} B)`);
  expect(total).toBe(`${app.kitOnly.jsTotal} B`);
  expect(css).toBe(`${app.kitOnly.cssLoaded} B`);
  expect(packages).toBe(String(app.nodeModules.packages));
  expect(http).toBe(`${app.idle.requests} requests`);
  expect(sockets).toBe(String(app.idle.webSockets));
  const contacts = Object.entries(app.idle.hosts);
  if (contacts.length === 0) expect(hosts).toBe("None");
  for (const [host, count] of contacts) expect(hosts).toContain(`${host} × ${count}`);
});

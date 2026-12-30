import { createRoot } from "react-dom/client";
import { beforeEach, expect, test } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import results from "../../../../benchmarks/results.json";
import { Benchmarks } from "./benchmarks";

const { apps } = results;
const chart = page.getByRole("region", { name: "Initial JavaScript" });
const readout = chart.getByRole("status");
const network = page.getByRole("region", { name: "Requests before Connect" });

const press = (group: string, name: string) =>
  chart.getByRole("group", { name: group }).getByRole("button", { name, exact: true });
const bars = () => chart.getByRole("button", { name: /kB$/ }).elements();
const shows = async ({ kitOnly }: { kitOnly: { jsLoaded: number } }, note: string) => {
  const bytes = kitOnly.jsLoaded.toLocaleString("en-US");
  await expect.poll(() => readout.element().textContent).toContain(`${bytes} bytes`);
  expect(readout.element().textContent).toContain(note);
  expect(bars()).toHaveLength(4);
};

beforeEach(() => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  root.render(<Benchmarks />);
  return () => {
    root.unmount();
    host.remove();
  };
});

test("starts with comparable mobile setups and switches only the cropskit bar", async () => {
  const trace = network.getByRole("status");
  await network.getByRole("button", { name: /AppKit/ }).click();
  await expect.element(press("UI", "Prebuilt")).toHaveAttribute("aria-pressed", "true");
  await expect.element(press("WalletConnect", "On")).toHaveAttribute("aria-pressed", "true");
  await shows(apps["cropskit with WalletConnect"], "Base UI");
  await press("UI", "Headless").click();
  await expect.element(press("UI", "Prebuilt")).toHaveAttribute("aria-pressed", "false");
  await shows(apps["cropskit headless with WalletConnect"], "native <dialog>");
  await press("WalletConnect", "Off").click();
  await shows(apps["cropskit headless"], "native <dialog>");
  await press("UI", "Prebuilt").click();
  await shows(apps.cropskit, "Base UI");
  await press("WalletConnect", "On").click();
  await expect.poll(() => readout.element().textContent).toContain("cropskit + WalletConnect");
  await expect.poll(() => trace.element().textContent).toContain("AppKit");
});

test("leaving a hovered bar restores the keyboard preview until focus leaves the chart", async () => {
  const rainbow = chart.getByRole("button", { name: /RainbowKit/ });
  const connect = chart.getByRole("button", { name: /ConnectKit/ });
  const app = apps["connectkit@1.9.2"];
  await rainbow.click();
  await userEvent.tab();
  await expect.element(connect).toHaveFocus();
  await chart.getByRole("button", { name: /AppKit/ }).hover();
  await expect.poll(() => readout.element().textContent).toContain("AppKit");
  await readout.hover();
  await expect.poll(() => readout.element().textContent).toContain("ConnectKit");
  await expect
    .poll(() => readout.element().textContent)
    .toContain(app.kitOnly.jsLoaded.toLocaleString("en-US"));
  await expect.poll(() => readout.element().textContent).toContain(app.kitOnly.baseline);
  await expect.poll(() => readout.element().textContent).not.toContain("Base UI");
  await network.getByRole("button", { name: /AppKit/ }).click();
  await expect.poll(() => readout.element().textContent).toContain("RainbowKit");
  await expect.element(rainbow).toHaveAttribute("aria-pressed", "true");
});

test("shows the measured destinations and request counts for each kit", async () => {
  const trace = network.getByRole("status");
  for (const [name, app] of [
    [/RainbowKit/, apps["@rainbow-me/rainbowkit@2.2.11"]],
    [/^cropskit \d/, apps.cropskit],
    [/AppKit/, apps["@reown/appkit@2.0.0"]],
    [/^cropskit \+ WalletConnect/, apps["cropskit with WalletConnect"]],
    [/^cropskit headless \d/, apps["cropskit headless"]],
    [/^cropskit headless \+ WalletConnect/, apps["cropskit headless with WalletConnect"]],
    [/ConnectKit/, apps["connectkit@1.9.2"]],
  ] as const) {
    const button = network.getByRole("button", { name });
    await button.click();
    await expect.element(button).toHaveAttribute("aria-pressed", "true");

    await expect.poll(() => trace.element().textContent).toContain(`${app.idle.requests} requests`);
    const hosts = Object.entries(app.idle.hosts);
    if (!hosts.length)
      await expect.poll(() => trace.element().textContent).toContain("No external hosts");
    const rows = trace.getByRole("listitem");
    expect(rows.elements()).toHaveLength(hosts.length);
    for (const [host, count] of hosts)
      await expect.element(rows.filter({ hasText: host })).toHaveTextContent(`${host}${count}`);
  }
});

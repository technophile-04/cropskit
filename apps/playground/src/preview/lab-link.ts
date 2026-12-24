import type { Config } from "wagmi";
import type { Report } from "../scenarios.ts";
import { onTraffic, traffic } from "./traffic.ts";

const find = (slot: string): HTMLElement | null =>
  document.querySelector(`[data-slot="${slot}"]:not(:disabled)`);

/** Clicks a slot of the DOM contract as soon as it is there. */
export async function click(slot: string): Promise<void> {
  const deadline = Date.now() + 5_000;
  while (!find(slot)) {
    if (Date.now() > deadline) return;
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  find(slot)?.click();
}

/** Tells the lab around this page what a user sees here, read from the DOM contract alone. */
export function report(config: Config, { isReturning }: { isReturning: boolean }): void {
  let last = "";
  const send = (): void => {
    const surface = document.querySelector<HTMLElement>("[data-cropskit][data-view]");
    const current: Report = {
      ...traffic(),
      isReturning,
      sessions: config.state.connections.size,
      state: find("connect-button")?.dataset["state"] ?? "loading",
      view: surface?.dataset["view"] ?? "form",
    };
    const message = JSON.stringify(current);
    if (message === last) return;
    last = message;
    parent.postMessage(current, location.origin);
  };
  new MutationObserver(send).observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
  });
  config.subscribe((state) => state.connections, send);
  onTraffic(send);
  send();
}

let pairingUri = "";

/** For a simulation inside the lab. */
export function installLabControls(config: Config): void {
  for (const connector of config.connectors)
    connector.emitter.on("message", ({ type, data }) => {
      if (type === "display_uri" && typeof data === "string") pairingUri = data;
    });
  // The links to wallet apps are real. In the lab they would replace the demo.
  window.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest('[data-slot="mobile-link"]'))
      event.preventDefault();
  });
  window.addEventListener("message", ({ data, origin }: MessageEvent<unknown>) => {
    if (origin !== location.origin || data !== "scan" || pairingUri === "") return;
    void import("./phone.ts").then(({ scanWithPhone }) => scanWithPhone(pairingUri));
  });
}

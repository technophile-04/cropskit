import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { chromium } from "playwright";
import type { TestProject } from "vite-plus/test/node";

declare module "vite-plus/test" {
  interface ProvidedContext {
    /** Where the docs site is. */
    site: string;
  }
}

const web = resolve(import.meta.dirname, "../../apps/web");

/** The first visit has Vite bundle what a page imports, which then reloads it under a test. */
async function warmUp(site: string): Promise<void> {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    // Slow while the other checks of `verify:fast` run next to it.
    for (const path of ["/lab", "/", "/docs/reference/react", "/docs/learn/connection-flow"])
      await page.goto(site + path, { waitUntil: "networkidle", timeout: 120_000 });
  } finally {
    await browser.close();
  }
}

/**
 * Serves the docs site to all tests of a run. Vite serves a project once at a time and says where, so
 * a server that is already up, such as the one of `pnpm --filter @cropskit/web dev`, does as well.
 */
export default async function serveSite({ provide }: TestProject): Promise<() => void> {
  const server = spawn(
    resolve(web, "node_modules/.bin/vite"),
    ["dev", "--host", "127.0.0.1", "--port", "0"],
    { cwd: web, env: { ...process.env, NO_COLOR: "1" } },
  );
  let output = "";
  const site = await new Promise<string>((found, fail) => {
    const read = (chunk: unknown): void => {
      output += String(chunk);
      const [address] = /http:\/\/(?:127\.0\.0\.1|localhost):\d+/.exec(output) ?? [];
      if (address) found(address);
    };
    server.stdout.on("data", read);
    server.stderr.on("data", read);
    server.on("exit", () => fail(new Error(`The site did not start:\n${output}`)));
  });
  try {
    await warmUp(site);
  } catch (error) {
    server.kill();
    throw error;
  }
  provide("site", site);
  return () => void server.kill();
}

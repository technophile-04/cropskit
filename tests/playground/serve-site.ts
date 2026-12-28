import { type ChildProcessWithoutNullStreams, execFile, spawn } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";
import type { TestProject } from "vite-plus/test/node";

declare module "vite-plus/test" {
  interface ProvidedContext {
    /** Where the docs site is. */
    site: string;
  }
}

const web = resolve(import.meta.dirname, "../../apps/web");
const vite = resolve(web, "node_modules/.bin/vite");
const START_MS = 30_000;
const options = {
  cwd: web,
  // Vitest sets `NODE_ENV` to `test`, and Vite would then build the site with React's development code.
  env: { ...process.env, NODE_ENV: undefined, NO_COLOR: "1" },
};

/** Waits for the server to say where it is, which it does once it answers. */
async function addressOf(server: ChildProcessWithoutNullStreams): Promise<string> {
  let [stdout, stderr] = ["", ""];
  let deadline: NodeJS.Timeout | undefined;
  try {
    return await new Promise((found, fail) => {
      const giveUp = (reason: string): void => fail(new Error(`${reason}:\n${stdout}${stderr}`));
      server.stdout.on("data", (chunk) => {
        stdout += String(chunk);
        // The last line may still be missing its end, and with it a part of the port.
        const lines = stdout.slice(0, stdout.lastIndexOf("\n") + 1);
        const [, address] =
          /Local: +(http:\/\/(?:127\.0\.0\.1|localhost):\d+)\/?\s*$/m.exec(lines) ?? [];
        if (address) found(address);
      });
      server.stderr.on("data", (chunk) => void (stderr += String(chunk)));
      server.on("error", fail);
      server.on("exit", () => giveUp("The site did not start"));
      deadline = setTimeout(() => giveUp("The site took too long to start"), START_MS);
    });
  } finally {
    clearTimeout(deadline);
  }
}

/**
 * Builds the docs site, and serves it to all tests of a run. The dev server would compile each page on
 * its first visit, which holds up every other test that is loading one.
 */
export default async function serveSite({ provide }: TestProject): Promise<() => void> {
  // It names every page and file that it writes, and a failure comes with all of that.
  await promisify(execFile)(vite, ["build"], { ...options, maxBuffer: 64 * 1024 * 1024 });
  const server = spawn(vite, ["preview", "--host", "127.0.0.1", "--port", "0"], options);
  let site: string;
  try {
    site = await addressOf(server);
  } catch (error) {
    server.kill();
    throw error;
  }
  provide("site", site);
  return () => void server.kill();
}

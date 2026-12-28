import { execFile, spawn } from "node:child_process";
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
const options = {
  cwd: web,
  // Vitest sets `NODE_ENV` to `test`, and Vite would then build the site with React's development code.
  env: { ...process.env, NODE_ENV: undefined, NO_COLOR: "1" },
};

/**
 * Builds the docs site, and serves it to all tests of a run. The dev server would compile each page on
 * its first visit, which holds up every other test that is loading one.
 */
export default async function serveSite({ provide }: TestProject): Promise<() => void> {
  // It names every page and file that it writes, and a failure comes with all of that.
  await promisify(execFile)(vite, ["build"], { ...options, maxBuffer: 64 * 1024 * 1024 });
  const server = spawn(vite, ["preview", "--host", "127.0.0.1", "--port", "0"], options);
  let output = "";
  const site = await new Promise<string>((found, fail) => {
    const read = (chunk: unknown): void => {
      output += String(chunk);
      const [address] = /http:\/\/127\.0\.0\.1:\d+/.exec(output) ?? [];
      if (address) found(address);
    };
    server.stdout.on("data", read);
    server.stderr.on("data", read);
    server.on("exit", () => fail(new Error(`The site did not start:\n${output}`)));
  });
  provide("site", site);
  return () => void server.kill();
}

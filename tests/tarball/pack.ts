import { execFile } from "node:child_process";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

export const repo = resolve(import.meta.dirname, "../..");
export const run = promisify(execFile);

/** The packages under test, packed the way they are published. */
export const PACKAGES = ["core", "react", "ui", "walletconnect"];
export const TARBALLS = PACKAGES.map((name) => `cropskit-${name}.tgz`);

/** SDKs an app must never receive unless it asks for them. */
const VENDOR_SDKS =
  /^(@walletconnect|@reown|@metamask|@coinbase|@base-org|@safe-global|@privy-io|@dynamic-labs|@getpara|thirdweb|porto|accounts)\b/;
export const vendorSdks = (installed: readonly string[]): string[] =>
  installed.filter((name) => VENDOR_SDKS.test(name));

export async function packAll(directory: string, packages = PACKAGES): Promise<void> {
  await Promise.all(
    packages.map((name) =>
      run("pnpm", ["pack", "--out", join(directory, `cropskit-${name}.tgz`)], {
        cwd: join(repo, "packages", name),
      }),
    ),
  );
}

/** Runs a command from the repo root, so every app uses the repo's pinned pnpm. */
export async function exec(command: string, ...args: string[]): Promise<void> {
  try {
    await run(command, args, {
      cwd: repo,
      env: { ...process.env, CI: "1", NODE_ENV: undefined, NEXT_TELEMETRY_DISABLED: "1" },
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch (error) {
    const report = error instanceof Error && "stdout" in error ? String(error.stdout) : "";
    throw new Error(`${report}\n${String(error)}`, { cause: error });
  }
}

export const pnpm = (app: string, ...args: string[]): Promise<void> =>
  exec("pnpm", "--dir", app, ...args);

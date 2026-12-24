/**
 * Runs `tsc --noEmit` with `skipLibCheck: false`, tolerating only declarations that are broken upstream.
 * Usage: node scripts/check-types.ts <project directory>...
 */
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

/**
 * `wagmi@3.7.12` and `@wagmi/core@3.6.10` publish query types that fail on every TypeScript and
 * TanStack Query version we tried. The WalletConnect SDK's classes (2.26.2) do not match their own
 * base classes under `exactOptionalPropertyTypes`, and neither do the plugin options of Better Auth
 * 1.7.31, which only a test uses. Drop an entry once its package is fixed.
 */
const BROKEN_UPSTREAM = new Set([
  "wagmi",
  "@wagmi/core",
  "@walletconnect/core",
  "@walletconnect/sign-client",
  "better-auth",
  "@better-auth/core",
]);

const tsc = resolve(import.meta.dirname, "../node_modules/.bin/tsc");

/** The installed package a diagnostic points into, or undefined for the project's own files. */
function owningPackage(diagnostic: string): string | undefined {
  const [file = ""] = diagnostic.split("(", 1);
  const [, path] = file.match(/.*node_modules\/((?:@[^/]+\/)?[^/]+)\//) ?? [];
  return path;
}

function check(project: string): boolean {
  const args = ["--noEmit", "--pretty", "false", "--skipLibCheck", "false", "-p", project];
  const { status, stdout, stderr } = spawnSync(tsc, args, { encoding: "utf8" });
  // Each diagnostic starts at column 0; its explanation lines are indented.
  const diagnostics = stdout.split(/\n(?=\S)/).filter((entry) => entry.trim() !== "");

  const upstream = new Map<string, number>();
  const failures = diagnostics.filter((diagnostic) => {
    const owner = owningPackage(diagnostic);
    if (owner === undefined || !BROKEN_UPSTREAM.has(owner)) return true;
    upstream.set(owner, (upstream.get(owner) ?? 0) + 1);
    return false;
  });

  for (const [owner, count] of upstream)
    console.log(`${count} known upstream error${count === 1 ? "" : "s"} in ${owner}`);
  for (const failure of failures) console.error(failure);
  if (status !== 0 && diagnostics.length === 0)
    console.error(stderr || `tsc exited with ${status}`);
  return failures.length === 0 && (status === 0 || upstream.size > 0);
}

const projects = process.argv.slice(2);
if (projects.length === 0)
  throw new Error("Usage: node scripts/check-types.ts <project directory>...");
for (const project of projects) {
  const ok = check(resolve(project));
  console.log(`${ok ? "✓" : "✗"} types in ${project}`);
  if (!ok) process.exitCode = 1;
}

import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { vi } from "vite-plus/test";

const bin = resolve(import.meta.dirname, "../src/bin.ts");

/** Starting a process takes seconds while the rest of `pnpm verify:fast` keeps the machine busy. */
vi.setConfig({ testTimeout: 30_000 });

export type Run = { exitCode: number | null; stdout: string; stderr: string };

/** Runs the CLI the way a shell does. */
export async function run(args: readonly string[], options: { cwd?: string } = {}): Promise<Run> {
  const child = spawn(process.execPath, [bin, ...args], options);
  let [stdout, stderr] = ["", ""];
  child.stdout.on("data", (chunk: Buffer) => void (stdout += chunk.toString()));
  child.stderr.on("data", (chunk: Buffer) => void (stderr += chunk.toString()));
  const exitCode = await new Promise<number | null>((done) => child.once("close", done));
  return { exitCode, stdout, stderr };
}

/** The same with `--json`. The whole of stdout has to be one JSON value, whatever happens. */
export async function runJson(
  args: readonly string[],
  options: { cwd?: string } = {},
): Promise<{ exitCode: number | null; json: any }> {
  const { exitCode, stdout } = await run([...args, "--json"], options);
  return { exitCode, json: JSON.parse(stdout) };
}

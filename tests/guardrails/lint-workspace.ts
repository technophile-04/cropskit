import { spawnSync } from "node:child_process";
import { cpSync, symlinkSync } from "node:fs";
import { join, resolve } from "node:path";
import { scratchDir } from "./scratch.ts";

const repo = resolve(import.meta.dirname, "../..");

/** Runs this repo's own `vp check` config over a workspace holding only the given files. */
export function checkFiles(files: Record<string, string>): { ok: boolean; output: string } {
  const dir = scratchDir(files);
  const sharedConfig = [
    "package.json",
    "pnpm-workspace.yaml",
    "vite.config.ts",
    "tooling",
    "tsconfig.base.json",
    "packages/tsconfig.json",
  ];
  for (const shared of sharedConfig)
    cpSync(join(repo, shared), join(dir, shared), { recursive: true });
  symlinkSync(join(repo, "node_modules"), join(dir, "node_modules"));

  const run = spawnSync("node_modules/.bin/vp", ["check", "--no-fmt", ...Object.keys(files)], {
    cwd: dir,
    encoding: "utf8",
  });
  return { ok: run.status === 0, output: run.stdout + run.stderr };
}

/** The same for a single file. */
export const check = (path: string, source: string): ReturnType<typeof checkFiles> =>
  checkFiles({ [path]: source });

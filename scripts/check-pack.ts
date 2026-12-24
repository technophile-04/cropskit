/**
 * Packs every package and fails when a tarball's exports or types would break a consumer.
 * Usage: node scripts/check-pack.ts [repo root]   (needs a fresh build)
 */
import { execFile } from "node:child_process";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const bin = (name: string): string => resolve(import.meta.dirname, "../node_modules/.bin", name);

/** Returns the failing tool's report, or undefined when the package is sound. */
async function findProblem(packageDir: string, tarball: string): Promise<string | undefined> {
  await run("pnpm", ["pack", "--out", tarball], { cwd: packageDir });
  const checks = [
    { tool: "publint", args: ["run", tarball, "--strict"] },
    { tool: "attw", args: [tarball, "--profile", "esm-only"] },
  ];
  for (const { tool, args } of checks) {
    try {
      await run(bin(tool), args);
    } catch (error) {
      const report = error instanceof Error && "stdout" in error ? String(error.stdout) : "";
      return `(${tool})\n${report}${String(error)}`;
    }
  }
  return undefined;
}

const packagesDir = join(resolve(process.argv[2] ?? "."), "packages");
const tarballs = await mkdtemp(join(tmpdir(), "cropskit-pack-"));
try {
  const entries = await readdir(packagesDir, { withFileTypes: true });
  const names = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  const reports = await Promise.all(
    names.map(async (name) => {
      const problem = await findProblem(join(packagesDir, name), join(tarballs, `${name}.tgz`));
      return { name, problem };
    }),
  );
  for (const { name, problem } of reports)
    console.log(problem === undefined ? `✓ @cropskit/${name}` : `✗ @cropskit/${name} ${problem}`);
  if (reports.some(({ problem }) => problem !== undefined)) process.exitCode = 1;
} finally {
  await rm(tarballs, { recursive: true, force: true });
}

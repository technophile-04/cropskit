/**
 * Fails when React Doctor finds anything to improve, down to a warning, in a package or an app that
 * is built on React. It runs offline: React Doctor's 0-100 score comes from a server, so we ask for
 * zero findings.
 * Usage: node scripts/check-react.ts [repo root]
 */
import { spawnSync } from "node:child_process";
import { globSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

type Manifest = {
  name: string;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
};
type Diagnostic = { filePath: string; line: number; rule: string; message: string };
/** `ok` says that the scan worked, whatever it found. */
type Report = { ok: boolean; projects: { diagnostics: Diagnostic[] }[] };

const doctor = resolve(import.meta.dirname, "../node_modules/.bin/react-doctor");
const flags = ["--json", "--yes", "--blocking", "warning", "--no-telemetry", "--no-supply-chain"];

/**
 * React Doctor also reads what a local build left behind, where CI has nothing. Delete this once it
 * skips the files that Git ignores.
 */
const isBuilt = ({ filePath }: Diagnostic): boolean =>
  /^(?:dist|\.output|\.vercel)\//.test(filePath);

/** What to print below a package's name, or undefined when it is healthy. */
function findProblem(packageDir: string): string | undefined {
  const { status, stdout, stderr } = spawnSync(doctor, [packageDir, ...flags], {
    encoding: "utf8",
    env: { ...process.env, REACT_DOCTOR_NO_TELEMETRY: "1" },
    maxBuffer: 64 * 1024 * 1024,
  });
  if (status === 0) return undefined;
  try {
    const { ok, projects }: Report = JSON.parse(stdout);
    const diagnostics = projects.flatMap((project) => project.diagnostics);
    if (ok && diagnostics.length > 0 && diagnostics.every(isBuilt)) return undefined;
    const findings = diagnostics
      .filter((diagnostic) => !isBuilt(diagnostic))
      .map(({ filePath, line, rule, message }) => `  ${filePath}:${line} ${rule}: ${message}`);
    if (findings.length > 0) return findings.join("\n");
  } catch {
    // It crashed before it could write a report, so show what it did say.
  }
  return `${stdout}${stderr}`;
}

const root = resolve(process.argv[2] ?? ".");
for (const path of globSync("{packages,apps}/*/package.json", { cwd: root }).toSorted()) {
  const manifest: Manifest = JSON.parse(readFileSync(join(root, path), "utf8"));
  const { name, dependencies, peerDependencies } = manifest;
  if ((peerDependencies?.["react"] ?? dependencies?.["react"]) === undefined) continue;
  const problem = findProblem(join(root, dirname(path)));
  console.log(problem === undefined ? `✓ ${name}` : `✗ ${name}\n${problem}`);
  if (problem !== undefined) process.exitCode = 1;
}

/**
 * Fails when React Doctor finds anything to improve, down to a warning, in a package built on React.
 * It runs offline: React Doctor's 0-100 score comes from a server, so we ask for zero findings.
 * Usage: node scripts/check-react.ts [repo root]
 */
import { spawnSync } from "node:child_process";
import { globSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

type Manifest = { name: string; peerDependencies?: Record<string, string> };
type Diagnostic = { filePath: string; line: number; rule: string; message: string };
type Report = { ok: boolean; projects: { diagnostics: Diagnostic[] }[] };

const doctor = resolve(import.meta.dirname, "../node_modules/.bin/react-doctor");
const flags = ["--json", "--yes", "--blocking", "warning", "--no-telemetry", "--no-supply-chain"];

/** What to print below a package's name, or undefined when it is healthy. */
function findProblem(packageDir: string): string | undefined {
  const { status, stdout, stderr } = spawnSync(doctor, [packageDir, ...flags], {
    encoding: "utf8",
    env: { ...process.env, REACT_DOCTOR_NO_TELEMETRY: "1" },
    maxBuffer: 64 * 1024 * 1024,
  });
  if (status === 0) return undefined;
  try {
    const { projects }: Report = JSON.parse(stdout);
    const findings = projects
      .flatMap(({ diagnostics }) => diagnostics)
      .map(({ filePath, line, rule, message }) => `  ${filePath}:${line} ${rule}: ${message}`);
    if (findings.length > 0) return findings.join("\n");
  } catch {
    // It crashed before it could write a report, so show what it did say.
  }
  return `${stdout}${stderr}`;
}

const root = resolve(process.argv[2] ?? ".");
for (const path of globSync("packages/*/package.json", { cwd: root }).toSorted()) {
  const { name, peerDependencies }: Manifest = JSON.parse(readFileSync(join(root, path), "utf8"));
  if (peerDependencies?.["react"] === undefined) continue;
  const problem = findProblem(join(root, dirname(path)));
  console.log(problem === undefined ? `✓ ${name}` : `✗ ${name}\n${problem}`);
  if (problem !== undefined) process.exitCode = 1;
}

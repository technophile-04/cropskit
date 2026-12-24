/**
 * Moves this checkout and the apps of the tarball tests to what npm has under a tag, such as `next`.
 * A package without that tag gets `latest`. It rewrites files, so use a checkout to throw away.
 * Usage: node scripts/use-release.ts <tag> && pnpm install --no-frozen-lockfile
 */
import { execFileSync } from "node:child_process";
import { globSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const tag = process.argv[2];
if (tag === undefined) throw new Error("Usage: node scripts/use-release.ts <tag>");
const repo = resolve(import.meta.dirname, "..");

const view = (spec: string, field: string): unknown =>
  JSON.parse(execFileSync("npm", ["view", spec, field, "--json"], { encoding: "utf8" }));
const versionOf = (name: string): string => {
  const tags = Object(view(name, "dist-tags"));
  return String(tags[tag] ?? tags.latest);
};

const wagmi = versionOf("wagmi");
const versions = {
  viem: versionOf("viem"),
  wagmi,
  // `wagmi` needs this very version, and two copies of it would not share their state.
  "@wagmi/core": String(view(`wagmi@${wagmi}`, "dependencies.@wagmi/core")),
};
console.log(versions);

const overrides = Object.entries(versions).map(([name, version]) => `  "${name}": ${version}\n`);
// A range such as `^2` accepts no prerelease, so the apps cannot insist on it here.
const isPrerelease = Object.values(versions).some((version) => version.includes("-"));
for (const file of globSync(
  ["pnpm-workspace.yaml", "tests/tarball/fixtures/*/pnpm-workspace.yaml"],
  { cwd: repo },
)) {
  const path = resolve(repo, file);
  const before = readFileSync(path, "utf8").replace(
    "strictPeerDependencies: true",
    `strictPeerDependencies: ${!isPrerelease}`,
  );
  const [head = "", ...rest] = before.split(/^overrides:\n/m);
  writeFileSync(path, `${head}overrides:\n${overrides.join("")}${rest.join("")}`);
}

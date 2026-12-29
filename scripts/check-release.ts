/**
 * Fails unless every package has the version that a release tag names, and prints that release's
 * notes from the changelog.
 * Usage: node scripts/check-release.ts <tag>
 */
import { globSync, readFileSync } from "node:fs";

const tag = process.argv[2] ?? "";

/** What stands below the heading of a version, up to the next version. */
function notesOf(version: string): string {
  const sections = readFileSync("CHANGELOG.md", "utf8").split(/^## /m);
  const section = sections.find((text) => text.split("\n", 1)[0]?.trim() === version) ?? "";
  return section.split("\n").slice(1).join("\n").trim();
}

function findProblems(version: string): string[] {
  const manifests = globSync("packages/*/package.json").map(
    (path): { name: string; version: string } => JSON.parse(readFileSync(path, "utf8")),
  );
  return [
    ...(manifests.length === 0 ? ["found no packages"] : []),
    ...manifests
      .filter((manifest) => manifest.version !== version)
      .map((manifest) => `${manifest.name} is ${manifest.version}, and ${tag} needs ${version}`),
    ...(notesOf(version) === "" ? [`CHANGELOG.md has no notes under "## ${version}"`] : []),
  ];
}

const [, version] = /^v(\d+\.\d+\.\d+)$/.exec(tag) ?? [];
const problems =
  version === undefined ? [`"${tag}" is not a tag such as v1.2.3`] : findProblems(version);
if (version === undefined || problems.length > 0) {
  for (const problem of problems) console.error(problem);
  process.exitCode = 1;
} else {
  console.log(notesOf(version));
}

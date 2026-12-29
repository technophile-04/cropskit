/**
 * Fails unless every package has the version that a release tag names, and prints that release's
 * notes from the changelog.
 * Usage: node scripts/check-release.ts <tag>
 */
import { globSync, readFileSync } from "node:fs";

const TAG = /^v((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))$/;
const tag = process.argv[2] ?? "";

type Line = { text: string; isCode: boolean };

/** The lines of a Markdown file, and which of them are in a fenced code block. */
function readLines(path: string): Line[] {
  let fence = "";
  return readFileSync(path, "utf8")
    .split("\n")
    .map((text) => {
      const [, marks = "", info = ""] = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(text) ?? [];
      if (fence === "") {
        fence = marks;
        return { text, isCode: marks !== "" };
      }
      // Only as many of the same marks, with nothing after them, end a block.
      if (marks.startsWith(fence) && info.trim() === "") fence = "";
      return { text, isCode: true };
    });
}

const isRelease = ({ text, isCode }: Line): boolean => !isCode && text.startsWith("## ");

/** What stands below the heading of a version, up to the next version. Empty without any text. */
function notesOf(version: string): string {
  const lines = readLines("CHANGELOG.md");
  const start = lines.findIndex((line) => isRelease(line) && line.text.slice(3).trim() === version);
  if (start === -1) return "";
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(isRelease);
  const notes = end === -1 ? rest : rest.slice(0, end);
  const hasText = notes.some(
    ({ text, isCode }) => text.trim() !== "" && (isCode || !/^#{1,6}\s/.test(text)),
  );
  return hasText
    ? notes
        .map(({ text }) => text)
        .join("\n")
        .trim()
    : "";
}

function findProblems(version: string): string[] {
  const published = globSync("packages/*/package.json")
    .map((path): { name: string; version: string; private?: boolean } =>
      JSON.parse(readFileSync(path, "utf8")),
    )
    .filter((manifest) => manifest.private !== true);
  return [
    ...(published.length === 0 ? ["found no packages"] : []),
    ...published
      .filter((manifest) => manifest.version !== version)
      .map((manifest) => `${manifest.name} is ${manifest.version}, and ${tag} needs ${version}`),
    ...(notesOf(version) === "" ? [`CHANGELOG.md has no notes under "## ${version}"`] : []),
  ];
}

const [, version] = TAG.exec(tag) ?? [];
const problems =
  version === undefined ? [`"${tag}" is not a tag such as v1.2.3`] : findProblems(version);
if (version === undefined || problems.length > 0) {
  for (const problem of problems) console.error(problem);
  process.exitCode = 1;
} else {
  console.log(notesOf(version));
}

/**
 * Fails when a commit in the range lacks a `Signed-off-by` trailer matching its author's email.
 * Usage: node scripts/check-dco.ts <base>..<head>
 */
import { execFileSync } from "node:child_process";

const range = process.argv[2];
if (range === undefined) throw new Error("Usage: node scripts/check-dco.ts <base>..<head>");

const FIELD = "%x1f";
const format = ["%h", "%s", "%ae", "%(trailers:key=Signed-off-by,valueonly)"].join(FIELD);
const log = execFileSync("git", ["log", "--no-merges", "-z", `--format=${format}`, range], {
  encoding: "utf8",
});
const commits = log.split("\0").filter((entry) => entry !== "");
const unsigned = commits.filter((entry) => {
  const [, , email = "", signOffs = ""] = entry.split("\x1f");
  return !signOffs.toLowerCase().includes(`<${email.toLowerCase()}>`);
});

if (unsigned.length > 0) {
  console.error("These commits need a sign-off from their author (see CONTRIBUTING.md):");
  for (const entry of unsigned) console.error(`  ${entry.split("\x1f").slice(0, 2).join(" ")}`);
  console.error(`Fix with: git rebase --signoff ${range.split("..")[0]}`);
  process.exitCode = 1;
} else {
  console.log(`${commits.length} commit${commits.length === 1 ? "" : "s"} signed off`);
}

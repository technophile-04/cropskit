import { execFileSync, spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { expect, test } from "vite-plus/test";
import { scratchDir } from "./scratch.ts";

const script = resolve(import.meta.dirname, "../../scripts/check-dco.ts");

/** Checks a range holding one commit by Ada with the given message, on top of an unsigned base. */
function checkDco(message: string): { ok: boolean; output: string } {
  const cwd = scratchDir();
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=Ada", "-c", "user.email=ada@example.com", ...args], {
      cwd,
    });
  const commit = (text: string) =>
    git("-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", text);
  git("init", "-q", "-b", "main");
  commit("base");
  git("switch", "-q", "-c", "topic");
  commit(message);
  const run = spawnSync(process.execPath, [script, "main..topic"], { cwd, encoding: "utf8" });
  return { ok: run.status === 0, output: run.stdout + run.stderr };
}

test("accepts a commit signed off by its author", () => {
  const { ok, output } = checkDco("feat: engine\n\nSigned-off-by: Ada <ada@example.com>");
  expect(output).toContain("1 commit signed off");
  expect(ok).toBe(true);
});

test.each([
  ["without a sign-off", "feat: engine"],
  ["signed off by someone else", "feat: engine\n\nSigned-off-by: Bob <bob@example.com>"],
])("rejects a commit %s", (_, message) => {
  const { ok, output } = checkDco(message);
  expect(output).toContain("feat: engine");
  expect(output).toContain("git rebase --signoff");
  expect(ok).toBe(false);
});

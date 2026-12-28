import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { basename } from "node:path";
import { expect, onTestFinished, test, vi } from "vite-plus/test";
import { workDir } from "../../scripts/work-dir.ts";
import { scratchDir } from "./scratch.ts";

/** Has `workDir` work in a temp directory that nobody else uses, and puts these folders there. */
function tempDirWith(...folders: string[]): string {
  const temp = scratchDir(Object.fromEntries(folders.map((name) => [`${name}/app/file`, ""])));
  vi.stubEnv("TMPDIR", temp);
  onTestFinished(() => void vi.unstubAllEnvs());
  return temp;
}

test("gives each caller a folder of its own, which names the process", async () => {
  tempDirWith();
  const [one, other] = await Promise.all([workDir("tarball"), workDir("tarball")]);
  expect(one).not.toBe(other);
  for (const dir of [one, other]) {
    expect(existsSync(dir)).toBe(true);
    expect(basename(dir)).toMatch(new RegExp(`^cropskit-tarball-${process.pid}-\\w{6}$`));
  }
});

/** The id of a process that has ended. */
const deadPid = (): number => spawnSync(process.execPath, ["--version"]).pid;

test("removes what a process that was killed left behind", async () => {
  const left = `cropskit-tarball-${deadPid()}-abc123`;
  const temp = tempDirWith(left);
  const dir = await workDir("tarball");
  expect(readdirSync(temp)).toEqual([basename(dir)]);
});

test("leaves alone what is still in use, and what is not its own", async () => {
  const dead = deadPid();
  const others = [
    // The first process of the system belongs to another user, who does not let us signal it.
    "cropskit-tarball-1-abc123",
    `cropskit-tarball-${process.ppid}-abc123`,
    `cropskit-registry-${dead}-abc123`,
    `cropskit-tarball-old-${dead}-abc123`,
    "cropskit-tarball-abc123",
  ];
  const temp = tempDirWith(...others);
  const dir = await workDir("tarball");
  expect(readdirSync(temp).toSorted()).toEqual([...others, basename(dir)].toSorted());
});

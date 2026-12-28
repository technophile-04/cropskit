import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // Any other refusal, such as EPERM, comes from a process that is there.
    return !(error instanceof Error && "code" in error && error.code === "ESRCH");
  }
}

/**
 * Creates a temp directory for this process, which has to remove it when it is done. A process that
 * gets killed can't, as when another check of `verify:fast` fails, so this first removes what those
 * left behind under the same name.
 */
export async function workDir(name: string): Promise<string> {
  const temp = tmpdir();
  const left = (await readdir(temp)).filter((entry) => {
    const [, owner, pid] = /^cropskit-(.+)-(\d+)-\w+$/.exec(entry) ?? [];
    return owner === name && !isRunning(Number(pid));
  });
  await Promise.all(
    left.map((entry) =>
      // Someone else may be removing it too. Whatever stays is for the next run.
      rm(join(temp, entry), { recursive: true, force: true }).catch(() => undefined),
    ),
  );
  return mkdtemp(join(temp, `cropskit-${name}-${process.pid}-`));
}

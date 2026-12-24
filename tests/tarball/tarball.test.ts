import { execFile } from "node:child_process";
import { cp, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";

const repo = resolve(import.meta.dirname, "../..");
const run = promisify(execFile);

/** SDKs an app must never receive unless it asks for them. */
const VENDOR_SDKS =
  /^(@walletconnect|@reown|@metamask|@coinbase|@base-org|@safe-global|@privy-io|@dynamic-labs|@getpara|thirdweb|porto|accounts)\b/;

const apps = [
  {
    name: "Next.js 16 (Turbopack)",
    fixture: "next",
    build: ["next", "build", "--turbopack"],
    output: ".next/server/app/index.html",
  },
  {
    name: "Next.js 16 (webpack)",
    fixture: "next",
    build: ["next", "build", "--webpack"],
    output: ".next/server/app/index.html",
  },
  { name: "Vite 8", fixture: "vite", build: ["vite", "build"], output: "dist/assets" },
];

let workDir: string;
let version: string;

beforeAll(async () => {
  workDir = await mkdtemp(join(tmpdir(), "cropskit-tarball-"));
  await run("pnpm", ["pack", "--out", join(workDir, "cropskit-core.tgz")], {
    cwd: join(repo, "packages/core"),
  });
  const { stdout } = await run("tar", [
    "-xzOf",
    join(workDir, "cropskit-core.tgz"),
    "package/package.json",
  ]);
  ({ version } = JSON.parse(stdout));
});

afterAll(() => rm(workDir, { recursive: true, force: true }));

/** Runs a command from the repo root, so every app uses the repo's pinned pnpm. */
async function exec(command: string, ...args: string[]): Promise<void> {
  try {
    await run(command, args, {
      cwd: repo,
      env: { ...process.env, CI: "1", NODE_ENV: undefined, NEXT_TELEMETRY_DISABLED: "1" },
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch (error) {
    const report = error instanceof Error && "stdout" in error ? String(error.stdout) : "";
    throw new Error(`${report}\n${String(error)}`, { cause: error });
  }
}

const pnpm = (app: string, ...args: string[]): Promise<void> => exec("pnpm", "--dir", app, ...args);

/** The text of a file, or of every file directly inside a directory. */
async function readOutput(path: string): Promise<string> {
  const files = await readdir(path).then(
    (names) => names.map((name) => join(path, name)),
    () => [path],
  );
  return (await Promise.all(files.map((file) => readFile(file, "utf8")))).join("\n");
}

describe.concurrent("the packed @cropskit/core tarball", () => {
  test.each(apps)(
    "installs, typechecks and builds in $name",
    async ({ name, fixture, build, output }) => {
      const app = join(workDir, name.replaceAll(/\W+/g, "-"));
      await cp(join(repo, "tests/tarball/fixtures", fixture), app, { recursive: true });
      await cp(join(workDir, "cropskit-core.tgz"), join(app, "cropskit-core.tgz"));

      await pnpm(app, "install", "--no-frozen-lockfile");
      const installed = await readdir(join(app, "node_modules/.pnpm"));
      expect(installed.filter((dependency) => VENDOR_SDKS.test(dependency))).toEqual([]);

      if (fixture === "next") await pnpm(app, "exec", "next", "typegen");
      await exec(process.execPath, join(repo, "scripts/check-types.ts"), app);

      await pnpm(app, "exec", ...build);
      expect(await readOutput(join(app, output))).toContain(version);
    },
  );
});

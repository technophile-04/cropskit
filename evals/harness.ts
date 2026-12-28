import { execFile, spawn } from "node:child_process";
import { cp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { workDir } from "../scripts/work-dir.ts";
import {
  bundleExtension,
  EXTENSION,
  type OnFinished,
  serve,
  visit,
} from "../tests/tarball/browser.ts";
import { exec, packAll, pnpm, repo } from "../tests/tarball/pack.ts";
import { serveRegistry } from "./registry.ts";

export type Finding = { code: string; file: string; fix: string };

/** An app outside the repo, and what an agent can do in it. */
export type App = {
  dir: string;
  read: (file: string) => Promise<string>;
  write: (file: string, content: string) => Promise<void>;
  edit: (file: string, change: (content: string) => string) => Promise<void>;
  pnpm: (...args: string[]) => Promise<void>;
  /** Runs `cropskit … --json` and returns what it printed, whatever the exit code. */
  cropskit: (...args: string[]) => Promise<any>;
  /** Typechecks the app and builds it for production. */
  build: () => Promise<void>;
  /** The packages in `node_modules`, the way pnpm names their directories. */
  packages: () => Promise<string[]>;
};

export type Lab = {
  /** Copies fixtures on top of each other into a new app, and installs it. */
  createApp: (name: string, ...fixtures: string[]) => Promise<App>;
  /** Builds nothing: opens the built app in a browser that has one wallet extension. */
  open: (app: App, onFinished: OnFinished) => ReturnType<typeof visit>;
  /** A skill from the published `@cropskit/cli`. */
  readSkill: (name: string) => Promise<string>;
  /** Runs a command of a guide in an app, and returns what it prints, whatever the exit code. */
  shell: (app: App, command: string) => Promise<string>;
  close: () => Promise<void>;
};

const PUBLISHED = (await readdir(join(repo, "packages"), { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map(({ name }) => name);

/** Packs every package, and puts the tarballs where `cropskit add` can get them. */
export async function openLab(): Promise<Lab> {
  const work = await workDir("evals");
  /** Undoes each step, as soon as there is something to undo. */
  const cleanUps = [() => rm(work, { recursive: true, force: true })];
  const close = async (): Promise<void> => {
    // One that fails must not keep the others from running, nor hide what went wrong before.
    for (const cleanUp of cleanUps.toReversed()) await cleanUp().catch(console.error);
  };
  try {
    return { ...(await setUp(work, cleanUps)), close };
  } catch (error) {
    await close();
    throw error;
  }
}

async function setUp(work: string, cleanUps: (() => Promise<void>)[]): Promise<Omit<Lab, "close">> {
  // Not the user's own cache, where what pnpm notes about our registry would stay behind.
  process.env["pnpm_config_cache_dir"] = join(repo, "node_modules/.cache/evals-pnpm");
  await packAll(work, PUBLISHED);
  const registry = await serveRegistry(work);
  cleanUps.push(async () => registry.close());
  const browser = await chromium.launch();
  cleanUps.push(() => browser.close());
  const extension = await bundleExtension();
  const { packageManager }: { packageManager: string } = JSON.parse(
    await readFile(join(repo, "package.json"), "utf8"),
  );

  async function createApp(name: string, ...fixtures: string[]): Promise<App> {
    const dir = join(work, name);
    for (const fixture of fixtures)
      await cp(join(repo, "evals/fixtures", fixture), dir, { recursive: true });
    const read: App["read"] = (file) => readFile(join(dir, file), "utf8");
    const write: App["write"] = (file, content) => writeFile(join(dir, file), content);
    const edit: App["edit"] = async (file, change) => {
      const before = await read(file);
      const after = change(before);
      if (after === before) throw new Error(`Nothing to change in ${file}:\n${before}`);
      await write(file, after);
    };
    await write(".npmrc", `@cropskit:registry=${registry.url}\n`);
    await edit("package.json", (text) =>
      JSON.stringify({ ...JSON.parse(text), packageManager }, null, 2),
    );
    await pnpm(dir, "install", "--no-frozen-lockfile");
    return {
      dir,
      read,
      write,
      edit,
      pnpm: (...args) => pnpm(dir, ...args),
      cropskit: (...args) => cropskit(dir, args),
      build: async () => {
        await pnpm(dir, "build");
        // After the build, because Next.js generates route types while it builds.
        await pnpm(dir, "exec", "tsc", "--noEmit");
      },
      packages: () => readdir(join(dir, "node_modules/.pnpm")),
    };
  }

  // The published command, installed the way a user gets it.
  const tools = join(work, "tools");
  await cp(join(repo, "evals/fixtures/tools"), tools, { recursive: true });
  await writeFile(join(tools, ".npmrc"), `@cropskit:registry=${registry.url}\n`);
  await exec("pnpm", "--dir", tools, "add", "@cropskit/cli");
  const bin = join(tools, "node_modules/.bin/cropskit");

  async function cropskit(cwd: string, args: readonly string[]): Promise<any> {
    const child = spawn(bin, [...args, "--json"], {
      cwd,
      env: { ...process.env, CI: "1", NODE_ENV: undefined },
    });
    let [stdout, stderr] = ["", ""];
    child.stdout.on("data", (chunk: Buffer) => void (stdout += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => void (stderr += chunk.toString()));
    await new Promise((done) => child.once("close", done));
    const output = JSON.parse(stdout);
    if (output.error) throw new Error(`${JSON.stringify(output.error)}\n${stderr}`);
    return output;
  }

  return {
    createApp,
    async open(app, onFinished) {
      const isNext = (await app.packages()).some((name) => name.startsWith("next@"));
      const url = await serve(
        app.dir,
        isNext ? ["next", "start"] : ["vite", "preview"],
        onFinished,
      );
      const opened = await visit(browser, url, extension, onFinished);
      opened.page.setDefaultTimeout(15_000);
      return opened;
    },
    readSkill: (name) =>
      readFile(join(tools, "node_modules/@cropskit/cli/skills", name, "SKILL.md"), "utf8"),
    shell: (app, command) =>
      new Promise((done) => {
        execFile("sh", ["-c", command], { cwd: app.dir }, (_error, stdout) => done(stdout.trim()));
      }),
  };
}

/** Connects with the kit's button, and checks that a reload keeps the wallet connected. */
export async function connect({ page }: Awaited<ReturnType<Lab["open"]>>): Promise<void> {
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await page.getByRole("dialog").getByRole("button", { name: EXTENSION.name }).click();
  const account = page.locator("[data-slot=connect-button][data-state=connected]");
  await account.waitFor();
  await page.reload();
  await account.waitFor();
}

/**
 * Applies a diff from a guide to a file. Guides leave out the lines around a change, so each line is
 * looked up by its text, below the one before it, and keeps the indentation that the file has.
 */
export function applyDiff(source: string, diff: string): string {
  const lines = source.split("\n");
  let at = 0;
  let shift = "";
  for (const line of diff.split("\n")) {
    const [sign, text] = [line[0], line.slice(1)];
    if (text.trim() === "") continue;
    if (sign === "+") {
      lines.splice(at, 0, shift + text);
      at += 1;
      continue;
    }
    const found = lines.findIndex((other, index) => index >= at && other.trim() === text.trim());
    if (found === -1) throw new Error(`The file has no line "${text.trim()}" below line ${at}.`);
    const indent = (lines[found] ?? "").search(/\S/) - text.search(/\S/);
    shift = " ".repeat(Math.max(0, indent));
    if (sign === "-") lines.splice(found, 1);
    at = sign === "-" ? found : found + 1;
  }
  return lines.join("\n");
}

/** The code blocks of a guide in one language, in order. */
export const snippets = (guide: string, language: string): string[] =>
  [...guide.matchAll(new RegExp(`^\`\`\`${language}\\n(.*?)^\`\`\``, "gms"))].map(
    ([, code = ""]) => code,
  );

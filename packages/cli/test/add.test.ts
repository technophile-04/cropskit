import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { describe, expect, onTestFinished, test, vi } from "vite-plus/test";
import { run, runJson } from "./run.ts";

const WAGMI_APP = { wagmi: "^3.7.12", viem: "^2.58.15", "@tanstack/react-query": "^5.108.9" };

/** An app with these files, and package managers on the PATH that only note what they are told. */
function project(files: Record<string, string> = {}, dependencies: object = WAGMI_APP) {
  const dir = mkdtempSync(join(tmpdir(), "cropskit-add-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const all = { "package.json": JSON.stringify({ dependencies }), ...files };
  for (const [file, content] of Object.entries(all)) writeFileSync(join(dir, file), content);
  const bin = join(dir, "bin");
  mkdirSync(bin);
  const log = join(dir, "commands.log");
  for (const name of ["pnpm", "npm", "yarn", "bun", "npx"]) {
    writeFileSync(
      join(bin, name),
      `#!/bin/sh\necho "${name} $*" >> "${log}"\necho "noise from ${name}"\nexit \${FAIL:-0}\n`,
    );
    chmodSync(join(bin, name), 0o755);
  }
  vi.stubEnv("PATH", `${bin}${delimiter}${process.env["PATH"]}`);
  onTestFinished(() => void vi.unstubAllEnvs());
  return {
    dir,
    /** Every install command that was really run. */
    ran: () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : []),
  };
}

const NAMES = "walletconnect privy dynamic thirdweb para safe base-account dev ui".split(" ");

describe("cropskit add", () => {
  test.each([
    ["pnpm-lock.yaml", "pnpm add"],
    ["yarn.lock", "yarn add"],
    ["bun.lock", "bun add"],
    ["package-lock.json", "npm install"],
    ["README.md", "npm install"],
  ])("uses the package manager that left %s", async (file, command) => {
    const { dir, ran } = project({ [file]: "" });
    const { exitCode, json } = await runJson(["add", "safe", "--cwd", dir]);
    expect(exitCode).toBe(0);
    const install = `${command} @cropskit/safe @cropskit/core @safe-global/safe-apps-sdk @safe-global/safe-apps-provider`;
    expect(json).toEqual({
      schemaVersion: 1,
      ok: true,
      name: "safe",
      install,
      installed: true,
      wiring: expect.stringContaining("connectors: [safeWallet("),
      guide: "node_modules/@cropskit/safe/AGENTS.md",
    });
    expect(ran()).toEqual([install]);
  });

  test("--dry-run says the same and installs nothing", async () => {
    const { dir, ran } = project();
    const { json } = await runJson(["add", "walletconnect", "--dry-run", "--cwd", dir]);
    expect(json).toMatchObject({
      ok: true,
      installed: false,
      install:
        "npm install @cropskit/walletconnect @cropskit/core @walletconnect/universal-provider",
    });
    const { stdout } = await run(["add", "walletconnect", "--dry-run"], { cwd: dir });
    expect(stdout).toContain(json.install);
    expect(stdout).toContain(json.wiring);
    expect(ran()).toEqual([]);
  });

  test("adds what cropskit builds on, if the app does not have it", async () => {
    const { dir } = project({}, { react: "^19.3.1", viem: "^2.58.15" });
    const { json } = await runJson(["add", "dev", "--dry-run", "--cwd", dir]);
    expect(json.install).toBe(
      "npm install @cropskit/dev @cropskit/core wagmi@^3 @tanstack/react-query@^5",
    );
  });

  test("shows the providers too, to an app that has no wagmi yet", async () => {
    const fresh = project({}, { react: "^19.3.1" }).dir;
    const { json } = await runJson(["add", "ui", "--dry-run", "--cwd", fresh]);
    expect(json.setup).toContain("<WagmiProvider ");
    expect(json.wiring).toContain("<ConnectButton ");
    const { stdout } = await run(["add", "ui", "--dry-run"], { cwd: fresh });
    expect(stdout.indexOf(json.setup)).toBeLessThan(stdout.indexOf(json.wiring));
    expect(stdout).toContain(json.setup);

    const { json: known } = await runJson(["add", "ui", "--dry-run", "--cwd", project().dir]);
    expect(known).not.toHaveProperty("setup");
  });

  test.each(NAMES)("%s shows code that doctor has nothing against", async (name) => {
    const { dir } = project({}, { react: "^19.3.1" });
    const { json: added } = await runJson(["add", name, "--dry-run", "--cwd", dir]);
    const app = project({
      "wiring.tsx": added.wiring,
      ...(added.setup && { "setup.tsx": added.setup }),
    });
    const { json } = await runJson(["doctor", "--cwd", app.dir]);
    const inCode = json.findings.filter(({ file }: { file: string }) => file !== "package.json");
    expect(inCode).toEqual([]);
  });

  test("ui is source code to own in an app with shadcn, and the ready-made kit elsewhere", async () => {
    const owned = project({ "components.json": "{}" });
    const { json: block } = await runJson(["add", "ui", "--cwd", owned.dir]);
    expect(block).toMatchObject({
      install: "npx shadcn@latest add technophile-04/cropskit/cropskit-connect",
      wiring: expect.stringContaining('from "@/components/cropskit-connect"'),
    });
    expect(owned.ran()).toEqual([block.install]);

    const { json: kit } = await runJson(["add", "ui", "--dry-run", "--cwd", project().dir]);
    expect(kit).toMatchObject({
      install: "npm install @cropskit/ui @cropskit/core @cropskit/react",
      wiring: expect.stringContaining('import "@cropskit/ui/styles.css";'),
      note: expect.stringContaining("shadcn"),
    });
  });

  test("--registry takes the block from somewhere else", async () => {
    const { dir } = project({ "components.json": "{}" });
    const args = [
      "add",
      "ui",
      "--dry-run",
      "--cwd",
      dir,
      "--registry",
      "./r/cropskit-connect.json",
    ];
    const { json } = await runJson(args);
    expect(json.install).toBe("npx shadcn@latest add ./r/cropskit-connect.json");
  });

  test("says so when the install fails", async () => {
    const { dir } = project();
    vi.stubEnv("FAIL", "7");
    const { exitCode, json } = await runJson(["add", "privy", "--cwd", dir]);
    expect(exitCode).toBe(1);
    expect(json.error).toMatchObject({
      code: "E_INSTALL_FAILED",
      message: expect.stringContaining("npm install @cropskit/privy"),
    });
  });

  test.each([[["add"]], [["add", "metamask"]]])("lists what there is for %j", async (args) => {
    const { exitCode, json } = await runJson([...args, "--cwd", project().dir]);
    expect(exitCode).toBe(2);
    for (const name of NAMES) expect(json.error.message).toContain(name);
  });
});

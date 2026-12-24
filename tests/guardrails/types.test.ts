import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { expect, test } from "vite-plus/test";
import { scratchDir } from "./scratch.ts";

const script = resolve(import.meta.dirname, "../../scripts/check-types.ts");

/** Typechecks a project whose `main.ts` imports `dependency`, installed with the given declarations. */
function checkTypes(
  dependency: string,
  declarations: string,
  main = `import "${dependency}";`,
): { ok: boolean; output: string } {
  const dir = scratchDir({
    "tsconfig.json": JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        module: "esnext",
        moduleResolution: "bundler",
        types: [],
      },
      include: ["main.ts"],
    }),
    "main.ts": main,
    [`node_modules/${dependency}/package.json`]: JSON.stringify({
      name: dependency,
      types: "index.d.ts",
    }),
    [`node_modules/${dependency}/index.d.ts`]: declarations,
  });
  const run = spawnSync(process.execPath, [script, dir], { encoding: "utf8" });
  return { ok: run.status === 0, output: run.stdout + run.stderr };
}

const broken = "export declare const x: Missing;";
const sound = "export declare const x: number;";

test("passes a sound project", () => {
  expect(checkTypes("viem", sound)).toMatchObject({ ok: true });
});

test("fails on an error in the project's own source", () => {
  const { ok, output } = checkTypes("viem", sound, 'export const x: number = "one";');
  expect(output).toContain("main.ts");
  expect(ok).toBe(false);
});

test.each(["@cropskit/core", "viem"])("fails on broken declarations in %s", (dependency) => {
  const { ok, output } = checkTypes(dependency, broken);
  expect(output).toContain("Cannot find name 'Missing'");
  expect(ok).toBe(false);
});

test.each(["wagmi", "@wagmi/core", "@walletconnect/core", "@walletconnect/sign-client"])(
  "reports but tolerates broken declarations in %s",
  (dependency) => {
    const { ok, output } = checkTypes(dependency, broken);
    expect(output).toContain(`1 known upstream error in ${dependency}`);
    expect(ok).toBe(true);
  },
);

test("fails when tsc cannot run the project at all", () => {
  const run = spawnSync(process.execPath, [script, scratchDir()], { encoding: "utf8" });
  expect(run.status).not.toBe(0);
});

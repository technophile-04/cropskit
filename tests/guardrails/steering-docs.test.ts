import { spawnSync } from "node:child_process";
import { existsSync, globSync, mkdirSync, readFileSync, symlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, test } from "vite-plus/test";
import { scratchDir } from "./scratch.ts";

const repo = resolve(import.meta.dirname, "../..");
const read = (path: string): string => readFileSync(resolve(repo, path), "utf8");

/** Typechecks files as an app would: against the packages' public entries, strictly. */
function checkTypes(files: Record<string, string>): { output: string } {
  const dir = scratchDir({
    ...files,
    "tsconfig.json": JSON.stringify({
      extends: join(repo, "tsconfig.base.json"),
      // wagmi's own declarations have errors; `scripts/check-types.ts` keeps an eye on those.
      compilerOptions: {
        skipLibCheck: true,
        declaration: false,
        isolatedDeclarations: false,
        jsx: "react-jsx",
      },
      include: ["."],
    }),
  });
  mkdirSync(join(dir, "node_modules"));
  symlinkSync(join(repo, "node_modules/@cropskit"), join(dir, "node_modules/@cropskit"));
  const peers = {
    react: ["@tanstack", "@types", "react", "wagmi"],
    testing: ["@wagmi", "viem", "vitest"],
    ui: ["@base-ui"],
    privy: ["@privy-io"],
    dynamic: ["@dynamic-labs"],
    thirdweb: ["thirdweb"],
    para: ["@getpara"],
  };
  for (const [name, dependencies] of Object.entries(peers))
    for (const peer of dependencies)
      symlinkSync(
        join(repo, "packages", name, "node_modules", peer),
        join(dir, "node_modules", peer),
      );
  const { stdout, stderr } = spawnSync(join(repo, "node_modules/.bin/tsc"), ["-p", dir], {
    encoding: "utf8",
  });
  return { output: stdout + stderr };
}

const packageGuides = globSync(["packages/*/AGENTS.md", "packages/*/skills/*/SKILL.md"], {
  cwd: repo,
});
const guides = ["AGENTS.md", ...packageGuides];
const packageReadmes = globSync("packages/*/README.md", { cwd: repo });

test.each(guides)("%s stays within 8 KiB", (doc) => {
  expect(Buffer.byteLength(read(doc))).toBeLessThanOrEqual(8 * 1024);
});

test("every published package ships its AGENTS.md", () => {
  const missing = globSync("packages/*/package.json", { cwd: repo }).filter((path) => {
    const { private: isPrivate, files }: { private?: boolean; files: string[] } = JSON.parse(
      read(path),
    );
    const guide = join(dirname(path), "AGENTS.md");
    return !isPrivate && !(files.includes("AGENTS.md") && existsSync(resolve(repo, guide)));
  });
  expect(missing).toEqual([]);
});

test("every TypeScript example in the package guides and READMEs compiles", () => {
  const examples = [...packageGuides, ...packageReadmes].flatMap((doc) =>
    [...read(doc).matchAll(/```(tsx?)\n(.*?)```/gs)].map(
      ([, language = "", source = ""], index) => [
        `${doc.replaceAll(/\W/g, "-")}-${index}.${language}`,
        source,
      ],
    ),
  );
  expect(examples.length).toBeGreaterThan(0);
  const { output } = checkTypes(Object.fromEntries(examples));
  expect(output).toBe("");
});

describe.each([
  ...guides,
  ...packageReadmes,
  "CHANGELOG.md",
  "CODING_STANDARDS.md",
  "CONTRIBUTING.md",
  "NON-GOALS.md",
  "README.md",
])("%s", (doc) => {
  test("has no file:line references, which rot on the next edit", () => {
    expect(read(doc).match(/[\w-]+\.(?:tsx?|m?js|json|ya?ml|md|css):\d+/g)).toBeNull();
  });

  test("links only to files that exist", () => {
    const links = [...read(doc).matchAll(/\]\((?!https?:|#)([^)#]+)/g)].map(
      ([, path = ""]) => path,
    );
    expect(links.filter((path) => !existsSync(resolve(repo, dirname(doc), path)))).toEqual([]);
  });
});

test("the package READMEs link only to docs pages that exist", () => {
  const urls: Record<string, string[]> = JSON.parse(read("apps/web/docs-urls.json"));
  const links = packageReadmes.flatMap((doc) =>
    [...read(doc).matchAll(/https:\/\/cropskit\.vercel\.app(\/docs[^)#\s]*)(?:#([^)\s]+))?/g)].map(
      ([, path = "", anchor]) => ({ doc, path, anchor }),
    ),
  );
  expect(new Set(links.map(({ doc }) => doc)).size).toBe(packageReadmes.length);
  const dead = links.filter(
    ({ path, anchor }) => !(anchor === undefined ? urls[path] : urls[path]?.includes(anchor)),
  );
  expect(dead).toEqual([]);
});

/** npm shows a README by itself, and takes a relative link to be one from the root of the repo. */
test.each(packageReadmes)("%s links to its files on GitHub, not next to it", (doc) => {
  const targets = [...read(doc).matchAll(/\]\(([^)\s]+)/g)].map(([, target = ""]) => target);
  expect(targets.filter((target) => !target.startsWith("https://"))).toEqual([]);
  const blob = "https://github.com/technophile-04/cropskit/blob/main/";
  const files = targets.filter((target) => target.startsWith(blob));
  const own = files.map((target) => target.slice(blob.length));
  expect(own).toEqual(
    expect.arrayContaining([`${dirname(doc)}/AGENTS.md`, `${dirname(doc)}/LICENSE`]),
  );
  expect(
    own.filter((path) => dirname(path) !== dirname(doc) || !existsSync(join(repo, path))),
  ).toEqual([]);
});

describe("cropskit commands in the guides", () => {
  const { stdout: help } = spawnSync(process.execPath, ["packages/cli/src/bin.ts", "--help"], {
    cwd: repo,
    encoding: "utf8",
  });
  const COMMAND = /(?:\bcropskit|@cropskit\/cli) ((?:add|doctor|dev)\b[^`\n]*|--\w+)/g;

  test.each([...guides, ...packageReadmes])("%s names only those that exist", (doc) => {
    const unknown = [...read(doc).matchAll(COMMAND)].flatMap(([, command = ""]) => {
      const [name = "", subcommand = ""] = command.split(" ");
      const verb = name === "dev" ? `dev ${subcommand}` : name;
      return [verb, ...(command.match(/--[\w-]+/g) ?? [])].filter((word) => !help.includes(word));
    });
    expect(unknown).toEqual([]);
  });

  test("notices one that does not", () => {
    expect(help).toContain("dev status");
    expect(help).not.toContain("dev explode");
  });
});

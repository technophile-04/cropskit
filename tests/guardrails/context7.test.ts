import { existsSync, globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vite-plus/test";

const repo = resolve(import.meta.dirname, "../..");
const read = (path: string): string => readFileSync(resolve(repo, path), "utf8");

type Context7 = {
  $schema: string;
  projectTitle: string;
  description: string;
  folders: string[];
  excludeFolders: string[];
  excludeFiles: string[];
  rules: string[];
};
const config: Context7 = JSON.parse(read("context7.json"));
const { projectTitle, description, folders, excludeFolders, excludeFiles, rules } = config;

/** What we may add later: another branch, older versions, and the claim that we own the library. */
const OPTIONAL = new Set(["branch", "previousVersions", "url", "public_key"]);

/** Context7 skips what breaks its schema, and says so only in its own logs. */
test("context7.json keeps to the schema that it names", () => {
  const required = Object.entries(config).filter(([key]) => !OPTIONAL.has(key));
  expect(Object.fromEntries(required)).toEqual({
    $schema: "https://context7.com/schema/context7.json",
    projectTitle: "cropskit",
    description: expect.any(String),
    folders: expect.any(Array),
    excludeFolders: expect.any(Array),
    excludeFiles: expect.any(Array),
    rules: expect.any(Array),
  });
  expect(description.length).toBeGreaterThanOrEqual(10);
  expect(description.length).toBeLessThanOrEqual(500);
  for (const list of [folders, excludeFolders, excludeFiles, rules]) {
    expect(list.filter((entry) => typeof entry !== "string")).toEqual([]);
    expect(new Set(list).size).toBe(list.length);
    expect(list.filter((entry) => entry.length < 1 || entry.length > 255)).toEqual([]);
  }
  expect(folders.length).toBeLessThanOrEqual(50);
  expect(excludeFolders.length).toBeLessThanOrEqual(50);
  expect(excludeFiles.length).toBeLessThanOrEqual(100);
  expect(rules.length).toBeLessThanOrEqual(50);
  expect(excludeFiles.filter((name) => /[/\\]/.test(name))).toEqual([]);
});

test("the paths that it includes and excludes exist", () => {
  expect(folders.length).toBeGreaterThan(0);
  expect(folders.filter((path) => !existsSync(resolve(repo, path)))).toEqual([]);
  expect(excludeFolders.filter((path) => globSync(path, { cwd: repo }).length === 0)).toEqual([]);
});

/** The names that the glossary rules out, without the code marks around some of them. */
const retired = [...read("GLOSSARY.md").matchAll(/^_Avoid_: (.+)$/gm)].flatMap(([, names = ""]) =>
  names.split(", ").map((name) => name.replaceAll("`", "")),
);

test("its prose has no em dash, and no name that the glossary retired", () => {
  expect(retired).toContain("Hostile wallet");
  const prose = [projectTitle, description, ...rules];
  expect(prose.filter((text) => text.includes("—"))).toEqual([]);
  const used = retired.filter((name) =>
    prose.some((text) => new RegExp(`\\b${name}\\b`, "i").test(text)),
  );
  expect(used).toEqual([]);
});

test("the cropskit entries that its rules name are public", () => {
  const named = rules.flatMap((rule) =>
    [...rule.matchAll(/`(@cropskit\/[^`]+)`/g)].map(([, specifier = ""]) => specifier),
  );
  expect(named.length).toBeGreaterThan(0);
  const missing = named.filter((specifier) => {
    const [, name = "", ...rest] = specifier.split("/");
    const { publishConfig }: { publishConfig: { exports: Record<string, unknown> } } = JSON.parse(
      read(`packages/${name}/package.json`),
    );
    const entry = [".", ...rest].join("/").replace(/\*$/, "");
    return !Object.keys(publishConfig.exports).some((key) =>
      specifier.endsWith("*") ? key.startsWith(entry) : key === entry,
    );
  });
  expect(missing).toEqual([]);
});

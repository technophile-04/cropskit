import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "vite-plus/test";
import { SLOTS } from "../../apps/web/src/lib/sandbox/dom-contract.ts";

const repo = resolve(import.meta.dirname, "../..");
const read = (path: string): string => readFileSync(resolve(repo, path), "utf8");

/** The names in the list that starts with this, in backticks. */
function documented(path: string, start: string): Set<string> {
  const lines = read(path).split("\n");
  const from = lines.findIndex((line) => line.startsWith(start));
  expect(from, `${path} has no line that starts with “${start}”`).toBeGreaterThan(-1);
  const length = lines
    .slice(from)
    .findIndex((line, index) => line === "" || (index > 0 && line.startsWith("- `data-")));
  const list = lines
    .slice(from, from + length)
    .join(" ")
    .slice(start.length);
  return new Set([...list.matchAll(/`([a-z-]+)`/g)].map(([, name = ""]) => name));
}

const LISTS = {
  "the reference": documented(
    "apps/web/content/docs/reference/ui/styles.mdx",
    "Stable `data-slot` values:",
  ),
  "the guide for agents": documented("packages/ui/AGENTS.md", "- `data-slot`:"),
};

/** Stylesheets that we show people as an example. */
const EXAMPLES = [
  "apps/web/src/components/playground/styles/win95.css",
  "apps/web/src/components/playground/styles/slop.css",
  ...globSync("apps/web/content/docs/{reference/ui,guides}/*.mdx", { cwd: repo }),
];

describe.each(Object.entries(LISTS))("the slots that %s promises", (_, slots) => {
  test("are all that our own examples select", () => {
    const missing = EXAMPLES.flatMap((path) =>
      [...read(path).matchAll(/data-slot="([a-z-]+)"/g)]
        .filter(([, name = ""]) => !slots.has(name))
        .map(([, name]) => `${path}: ${name}`),
    );
    expect([...new Set(missing)]).toEqual([]);
  });

  test("are all in the kit", () => {
    const source = globSync("packages/ui/src/*.tsx", { cwd: repo }).map(read).join("\n");
    expect([...slots].filter((name) => !source.includes(`"${name}"`))).toEqual([]);
  });
});

test("the reference and the guide for agents promise the same slots", () => {
  const [reference, guide] = Object.values(LISTS);
  expect([...(reference ?? [])].toSorted()).toEqual([...(guide ?? [])].toSorted());
});

test("the live map in the reference offers the slots that the reference promises", () => {
  expect([...SLOTS].toSorted()).toEqual([...LISTS["the reference"]].toSorted());
});

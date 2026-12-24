import { globSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { expect, test } from "vite-plus/test";

const repo = resolve(import.meta.dirname, "../..");

type Recipe = { packages: string[]; code: string; setup?: string };

const read = (guide: string): string => readFileSync(resolve(repo, guide), "utf8");
const firstSnippet = (text: string): string | undefined => /```tsx?\n(.*?)```/s.exec(text)?.[1];

/** What a package's guide says about setting it up. `steering-docs.test.ts` compiles the code. */
function recipeOf(guide: string): [string, Recipe][] {
  const text = read(guide);
  const [, install] = /^pnpm add (.+)$/m.exec(text) ?? [];
  const code = firstSnippet(text);
  if (!install || !code) return [];
  const name = dirname(guide).replace("packages/", "");
  // The guide of the ui leaves the config and the providers to the one below it.
  const setup = name === "ui" ? firstSnippet(read("packages/react/AGENTS.md")) : undefined;
  return [[name, { packages: install.split(" "), ...(setup && { setup }), code }]];
}

test("`cropskit add` says what the guides say (run `pnpm test recipes -u` to regenerate it)", async () => {
  const guides = globSync("packages/*/AGENTS.md", { cwd: repo }).toSorted();
  const recipes = Object.fromEntries(guides.flatMap(recipeOf));
  expect(Object.keys(recipes)).toEqual(
    "base-account dev dynamic para privy safe thirdweb ui walletconnect".split(" "),
  );
  await expect(`${JSON.stringify(recipes, null, 2)}\n`).toMatchFileSnapshot(
    resolve(repo, "packages/cli/src/recipes.json"),
  );
});

/** Every React app with `wagmi` has these. `cropskit add` installs those that are missing. */
const BASICS = new Set("wagmi @wagmi/core viem @tanstack/react-query react react-dom".split(" "));

test.each(globSync("packages/*/AGENTS.md", { cwd: repo }))(
  "%s has its reader install every peer",
  (guide) => {
    const [[, recipe] = []] = recipeOf(guide);
    if (!recipe) return;
    type Manifest = {
      peerDependencies: Record<string, string>;
      peerDependenciesMeta?: Record<string, { optional?: boolean }>;
    };
    const { peerDependencies, peerDependenciesMeta: meta = {} }: Manifest = JSON.parse(
      readFileSync(resolve(repo, dirname(guide), "package.json"), "utf8"),
    );
    const needed = Object.keys(peerDependencies).filter(
      (peer) => !BASICS.has(peer) && !meta[peer]?.optional,
    );
    expect(needed.filter((peer) => !recipe.packages.includes(peer))).toEqual([]);
  },
);

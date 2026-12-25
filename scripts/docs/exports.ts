/** Lists what the packages export, by asking the compiler, never by reading comments. */
import { globSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { API } from "typescript/sync";

type Manifest = { name: string; private?: boolean; exports?: Record<string, unknown> };

/** Every TypeScript entry point of the published packages, with the path of its source. */
export function entryPoints(root: string): Map<string, string> {
  const entries = new Map<string, string>();
  for (const path of globSync("packages/*/package.json", { cwd: root }).toSorted()) {
    const manifest: Manifest = JSON.parse(readFileSync(join(root, path), "utf8"));
    if (manifest.private) continue;
    for (const [subpath, target] of Object.entries(manifest.exports ?? {}))
      if (typeof target === "string" && target.endsWith(".ts"))
        entries.set(manifest.name + subpath.slice(1), join(root, dirname(path), target));
  }
  return entries;
}

/** The names that each entry point exports, types included. */
export function publicExports(root: string, workDir: string): Map<string, string[]> {
  const entries = entryPoints(root);
  const project = join(workDir, "exports/tsconfig.json");
  mkdirSync(dirname(project), { recursive: true });
  const config = {
    extends: join(root, "tsconfig.base.json"),
    compilerOptions: { skipLibCheck: true, jsx: "react-jsx" },
    files: [...entries.values()],
  };
  writeFileSync(project, JSON.stringify(config));

  const api = new API({ cwd: root });
  try {
    const [opened] = api.createSnapshot({ openProjects: [project] }).getProjects();
    if (!opened) throw new Error(`TypeScript could not open ${project}`);
    const { program, checker } = opened;
    return new Map(
      [...entries].map(([specifier, path]) => {
        const file = program.getSourceFile(path);
        const symbol = file && checker.getSymbolAtLocation(file);
        const names = symbol ? checker.getExportsOfModule(symbol).map(({ name }) => name) : [];
        return [specifier, names.toSorted()];
      }),
    );
  } finally {
    api.close();
  }
}

/** Where a signature can import each name from. The first entry point that has it will do. */
export const specifiersOf = (
  exported: ReadonlyMap<string, readonly string[]>,
): Map<string, string> =>
  new Map(
    [...exported]
      .toReversed()
      .flatMap(([specifier, names]) => names.map((name) => [name, specifier] as const)),
  );

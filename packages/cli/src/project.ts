import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { Failure } from "./failure.ts";

type Manifest = {
  packageManager?: string;
  version?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
};

export type Project = {
  /** Where its `package.json` is. */
  dir: string;
  /** The version ranges in `package.json`, by package name. */
  dependencies: Record<string, string>;
  /** The version of a package that the project really gets, or `undefined` if it is not installed. */
  installed(name: string): string | undefined;
  /** The command that adds packages, with this project's package manager. */
  addCommand(packages: readonly string[]): string[];
  /** The command that removes a package. */
  removeCommand(name: string): string[];
};

function readManifest(path: string): Manifest | undefined {
  if (!existsSync(path)) return undefined;
  try {
    const manifest: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (typeof manifest === "object" && manifest !== null) return manifest;
    throw new Error(`It holds ${String(manifest)} instead of an object.`);
  } catch (cause) {
    throw new Failure(
      "E_MANIFEST_INVALID",
      `${path} is not a valid manifest.`,
      "Fix the JSON in it. If a package manager wrote it, install the packages again.",
      { cause },
    );
  }
}

/** The directory and those above it, because workspaces keep things at their root. */
function upwards(from: string): string[] {
  const parent = dirname(from);
  return parent === from ? [from] : [from, ...upwards(parent)];
}

const LOCKFILES = {
  "pnpm-lock.yaml": "pnpm",
  "yarn.lock": "yarn",
  "bun.lock": "bun",
  "bun.lockb": "bun",
  "package-lock.json": "npm",
  // The fixtures of an app that was never installed, and new pnpm workspaces.
  "pnpm-workspace.yaml": "pnpm",
};

function packageManagerOf(dirs: readonly string[]): string {
  for (const dir of dirs) {
    const pinned = readManifest(join(dir, "package.json"))?.packageManager?.split("@")[0];
    if (pinned) return pinned;
    for (const [file, name] of Object.entries(LOCKFILES))
      if (existsSync(join(dir, file))) return name;
  }
  return "npm";
}

/** Reads the project in a directory. Fails with `E_NOT_A_PROJECT` if there is none. */
export function openProject(cwd: string): Project {
  const dir = resolve(cwd);
  const manifest = readManifest(join(dir, "package.json"));
  if (!manifest)
    throw new Failure(
      "E_NOT_A_PROJECT",
      `There is no package.json in ${dir}.`,
      "Run this in the directory of your app, or point to it with --cwd.",
    );
  const dirs = upwards(dir);
  const manager = packageManagerOf(dirs);
  return {
    dir,
    dependencies: {
      ...manifest.peerDependencies,
      ...manifest.devDependencies,
      ...manifest.dependencies,
    },
    installed(name) {
      for (const parent of dirs) {
        const found = readManifest(join(parent, "node_modules", name, "package.json"));
        if (found) return found.version;
      }
      return undefined;
    },
    addCommand: (packages) => [manager, manager === "npm" ? "install" : "add", ...packages],
    removeCommand: (name) => [manager, manager === "npm" ? "uninstall" : "remove", name],
  };
}

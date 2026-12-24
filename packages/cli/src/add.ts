import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Failure, usage } from "./failure.ts";
import type { Outcome } from "./outcome.ts";
import { openProject } from "./project.ts";
import RECIPES from "./recipes.json" with { type: "json" };

export type AddOptions = {
  cwd?: string | undefined;
  "dry-run"?: boolean | undefined;
  registry?: string | undefined;
};

type Step = {
  command: readonly string[];
  /** The config and the providers, for an app that has none yet. */
  setup?: string;
  /** Code to put in the app. */
  wiring: string;
  /** Where the package's own guide is, once it is installed. */
  guide?: string;
  note?: string;
};

/** What cropskit builds on. An app that has none of it yet gets it too. */
const BASICS = { wagmi: "^3", viem: "^2", "@tanstack/react-query": "^5" };

/** An item in this repo's own `registry.json`, which the shadcn CLI reads from GitHub. */
const BLOCK = "technophile-04/cropskit/cropskit-connect";
const BLOCK_WIRING = `import { ConnectButton } from "@/components/cropskit-connect";

export function Header() {
  return <ConnectButton />;
}
`;

const isRecipe = (name: string): name is keyof typeof RECIPES => Object.hasOwn(RECIPES, name);

/** `cropskit add`: installs an adapter or the UI, and says how to wire it up. */
export function add(name: string | undefined, options: AddOptions): Outcome {
  if (name === undefined || !isRecipe(name))
    throw usage(`\`cropskit add\` takes one of: ${Object.keys(RECIPES).join(", ")}.`);
  const project = openProject(options.cwd ?? ".");

  const setup =
    name === "ui" && project.dependencies["wagmi"] === undefined ? { setup: RECIPES.ui.setup } : {};

  const plan = (): Step => {
    const hasShadcn = existsSync(join(project.dir, "components.json"));
    if (name === "ui" && (hasShadcn || options.registry))
      return {
        command: ["npx", "shadcn@latest", "add", options.registry ?? BLOCK],
        ...setup,
        wiring: BLOCK_WIRING,
      };
    const { packages, code } = RECIPES[name];
    const basics = Object.entries(BASICS)
      .filter(([basic]) => project.dependencies[basic] === undefined)
      .map(([basic, range]) => `${basic}@${range}`);
    return {
      command: project.addCommand([...packages, ...basics]),
      ...setup,
      wiring: code,
      guide: `node_modules/@cropskit/${name}/AGENTS.md`,
      ...(name === "ui" && {
        note: "This is the ready-made kit. To own its source code instead, set up shadcn with `npx shadcn@latest init`, then run this again.",
      }),
    };
  };

  const { command, ...step } = plan();
  const install = command.join(" ");
  const installed = !options["dry-run"];
  if (installed) {
    const [program = "", ...args] = command;
    const { status } = spawnSync(program, args, {
      cwd: project.dir,
      // Their output is for people, and stdout is for ours.
      stdio: ["inherit", 2, 2],
      // Package managers are scripts there, which only a shell can start.
      shell: process.platform === "win32",
    });
    if (status !== 0)
      throw new Failure(
        "E_INSTALL_FAILED",
        `\`${install}\` did not succeed.`,
        "Its own output says why. Fix that, or run it yourself, then use --dry-run for the rest.",
      );
  }
  return {
    ok: true,
    data: { name, install, installed, ...step },
    text: [
      installed ? `Installed with: ${install}` : `Install with: ${install}`,
      ...(step.note ? [step.note] : []),
      ...(step.setup ? [`\nPut these providers around the app:\n\n${step.setup}`] : []),
      `\nThen wire it up:\n\n${step.wiring}`,
      ...(step.guide ? [`More in ${step.guide}`] : []),
    ],
  };
}

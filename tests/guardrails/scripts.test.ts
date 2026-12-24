import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vite-plus/test";

const { scripts }: { scripts: Record<string, string> } = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../../package.json"), "utf8"),
);

/** The commands a script ends up running, with the `pnpm` scripts it calls spelled out. */
function commandsOf(name: string): string[] {
  return (scripts[name] ?? "").split("&&").flatMap((part) => {
    const command = part.trim();
    // `pnpm run "/^(a|b)$/"` runs every script whose name matches, side by side.
    const [, pattern] = /^pnpm run (?:--\S+ )*"\/(.+)\/"$/.exec(command) ?? [];
    if (pattern !== undefined)
      return Object.keys(scripts)
        .filter((script) => new RegExp(pattern).test(script))
        .flatMap(commandsOf);
    const [, called = ""] = /^pnpm (?:run )?(\S+)$/.exec(command) ?? [];
    return called in scripts ? commandsOf(called) : [command];
  });
}

// Each of these reads `dist`, so on its own it has to build first. One build serves them all.
test.each(["check:pack", "check:size", "test:tarball", "verify", "verify:fast"])(
  "%s builds the packages once, before anything reads them",
  (name) => {
    const commands = commandsOf(name);
    expect(commands.filter((command) => command === "vp pack")).toHaveLength(1);
    const readers = /check-types|check-pack|check-size|--project tarball/;
    expect(commands.findIndex((command) => readers.test(command))).toBeGreaterThan(
      commands.indexOf("vp pack"),
    );
  },
);

test("verify:fast runs its checks side by side", () => {
  expect(scripts["verify:fast"]).toMatch(/^vp pack && pnpm run --workspace-concurrency=\d+ "\//);
});

test.each(["verify", "verify:fast"])("%s runs every check the standalone scripts run", (script) => {
  const verified = commandsOf(script);
  const standalone =
    "check check:react check:docs test test:ui check:pack check:size test:tarball".split(" ");
  for (const name of standalone)
    expect(verified, name).toEqual(expect.arrayContaining(commandsOf(name)));
});

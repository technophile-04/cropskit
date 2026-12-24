#!/usr/bin/env node
import { parseArgs } from "node:util";
import manifest from "../package.json" with { type: "json" };
import { add } from "./add.ts";
import { dev } from "./dev.ts";
import { doctor } from "./doctor.ts";
import { Failure, rootCauseOf, usage } from "./failure.ts";
import type { Outcome } from "./outcome.ts";

/** Goes up when a field of the JSON output changes its meaning or goes away. */
const SCHEMA_VERSION = 1;

const HELP = `cropskit ${manifest.version}

cropskit doctor [--cwd <dir>]                 what is wrong with an app's wallet setup
cropskit add <adapter|ui> [--cwd <dir>] [--dry-run] [--registry <address>]
                                              install an adapter or the UI, and show the code to
                                              wire it up; --dry-run only shows it
cropskit dev status [--address <address>]     what runs at --rpc, and an account's balance
cropskit dev accounts                         the accounts that the node can send for
cropskit dev fund --address <address> [--amount <eth>]
                                              add ETH to an account, 10 by default
cropskit dev impersonate --address <address>  let the node send for an account without its key
cropskit dev reset [--address <address>]      start the chain over; with --address, only stop
                                              impersonating that account and take its ETH away

  --cwd <dir>   the directory with the app's package.json, this one by default
  --rpc <url>   an Anvil or Hardhat node, http://127.0.0.1:8545 by default
  --registry <address>
                where \`npx shadcn add\` gets the UI from: a URL, a file or a GitHub address
  --json        print one JSON value: { schemaVersion, ok, ... }, with { error } if it failed
  --version, --help

Exit codes: 0 all is well, 1 something is wrong, 2 the command was not understood.`;

function parse(argv: string[]) {
  const options = {
    json: { type: "boolean" },
    help: { type: "boolean", short: "h" },
    version: { type: "boolean", short: "v" },
    "dry-run": { type: "boolean" },
    registry: { type: "string" },
    cwd: { type: "string" },
    rpc: { type: "string" },
    address: { type: "string" },
    amount: { type: "string" },
  } as const;
  try {
    return parseArgs({ args: argv, options, allowPositionals: true });
  } catch (error) {
    throw usage(error instanceof Error ? error.message : String(error));
  }
}

async function run(argv: string[]): Promise<Outcome> {
  const { values, positionals } = parse(argv);
  const { version } = manifest;
  if (values.version) return { ok: true, data: { version }, text: [version] };
  if (values.help) return { ok: true, data: { help: HELP }, text: [HELP] };
  const [command, name, ...rest] = positionals;
  if (rest.length > 0) throw usage(`"${rest.join(" ")}" is more than \`${command}\` takes.`);
  switch (command) {
    case "dev":
      return dev(name, values);
    case "add":
      return add(name, values);
    case "doctor":
      if (name !== undefined) throw usage(`"${name}" is more than \`cropskit doctor\` takes.`);
      return doctor(values.cwd ?? ".");
    default:
      throw usage(command === undefined ? "No command given." : `There is no "${command}".`);
  }
}

const unexpected = (cause: unknown): Failure =>
  new Failure(
    "E_UNEXPECTED",
    cause instanceof Error ? cause.message : String(cause),
    "Run it without --json for the stack trace. If the message does not say what to fix, report it.",
    { cause },
  );

const argv = process.argv.slice(2);
const isJson = argv.includes("--json");
const print = (value: object): void =>
  console.log(JSON.stringify({ schemaVersion: SCHEMA_VERSION, ...value }, null, 2));
try {
  const { ok, data, text } = await run(argv);
  if (isJson) print({ ok, ...data });
  else console.log(text.join("\n"));
  if (!ok) process.exitCode = 1;
} catch (error) {
  // For people, a bug of ours is best shown with its stack trace.
  if (!(error instanceof Failure || isJson)) throw error;
  const failure = error instanceof Failure ? error : unexpected(error);
  const { code, message, remediation } = failure;
  const cause = rootCauseOf(failure);
  if (isJson) print({ ok: false, error: { code, message, remediation, cause } });
  else
    console.error(
      [`${code}: ${message}`, remediation, ...(cause ? [`Caused by: ${cause}`] : [])].join("\n"),
    );
  process.exitCode = code === "E_USAGE" ? 2 : 1;
}

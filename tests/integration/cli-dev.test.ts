import { describe, expect, onTestFinished, test } from "vite-plus/test";
import { FUND_SAMPLE } from "../../apps/web/src/components/illustrations/fund-sample.ts";
import { ACCOUNT, short, STEPS, VAULT } from "../../apps/web/src/components/home/loop-steps.ts";
import CLI from "../../packages/cli/package.json" with { type: "json" };
import { run, runJson } from "../../packages/cli/test/run.ts";
import {
  ACCOUNTS,
  hasAnvil,
  type NodeKind,
  startAnvil,
  startStandIn,
} from "../../packages/dev/test/local-chain.ts";

const STRANGER = "0x1111111111111111111111111111111111111111";

async function standIn(kind: NodeKind) {
  const node = await startStandIn(kind);
  onTestFinished(node.stop);
  return node;
}

describe("cropskit dev", () => {
  test.each([
    ["anvil", "anvil"],
    ["hardhat2", "hardhat"],
    ["hardhat3", "hardhat"],
  ] as const)("status says that %s is there", async (kind, expected) => {
    const { url } = await standIn(kind);
    await expect(runJson(["dev", "status", "--rpc", url])).resolves.toEqual({
      exitCode: 0,
      json: {
        schemaVersion: 1,
        ok: true,
        node: { rpc: url, kind: expected, chainId: 31_337, blockNumber: 0 },
      },
    });
  });

  test("status --address adds an account's balance", async () => {
    const { url } = await standIn("anvil");
    const args = ["dev", "status", "--rpc", url, "--address", ACCOUNTS[0] ?? ""];
    const { json } = await runJson(args);
    expect(json.account).toEqual({ address: ACCOUNTS[0], balance: "10000" });
    const { stdout } = await run(args);
    expect(stdout).toContain(`anvil at ${url}, chain 31337, block 0`);
    expect(stdout).toContain(`${ACCOUNTS[0]}  10000 ETH`);
  });

  test("accounts lists who the node can send for, with balances in ETH", async () => {
    const { url } = await standIn("hardhat3");
    const { json } = await runJson(["dev", "accounts", "--rpc", url]);
    expect(json.accounts).toEqual(ACCOUNTS.map((address) => ({ address, balance: "10000" })));
  });

  test("fund adds to what the account has, 10 ETH unless told otherwise", async () => {
    const { url } = await standIn("hardhat2");
    const fund = async (...more: string[]) =>
      (await runJson(["dev", "fund", "--rpc", url, "--address", STRANGER, ...more])).json.account;
    await expect(fund()).resolves.toEqual({ address: STRANGER, balance: "10" });
    await expect(fund("--amount", "0.000000000000000001")).resolves.toEqual({
      address: STRANGER,
      balance: "10.000000000000000001",
    });
  });

  test("fund answers with everything that the homepage shows of it", async () => {
    const { url } = await standIn("anvil");
    const { json } = await runJson(["dev", "fund", "--rpc", url, "--address", STRANGER]);
    /** Such as `node` and `node.kind`. */
    const keysOf = (value: object): string[] =>
      Object.entries(value).flatMap(([key, inner]) => [
        key,
        ...(inner !== null && typeof inner === "object"
          ? keysOf(inner).map((name) => `${key}.${name}`)
          : []),
      ]);
    expect(keysOf(json)).toEqual(expect.arrayContaining(keysOf(FUND_SAMPLE)));
    // The sample's address is cut short, and its block is made up.
    expect(json).toMatchObject({
      ok: FUND_SAMPLE.ok,
      node: { kind: FUND_SAMPLE.node.kind, blockNumber: expect.any(Number) },
      account: { address: STRANGER, balance: FUND_SAMPLE.account.balance },
    });
  });

  test("prints what the homepage shows of a loop that impersonates an account", async () => {
    const chain = await standIn("anvil");
    /** Runs what the homepage shows, and cuts the answer as the homepage does. */
    const replay = async (command: string): Promise<string[]> => {
      const args = command.replace(short(ACCOUNT), ACCOUNT).replace(short(VAULT), VAULT).split(" ");
      const { stdout } = await run([...args.slice(1), "--rpc", chain.url]);
      return stdout
        .replace(chain.url, "http://127.0.0.1:8545")
        .replaceAll(/0x[0-9a-f]{40}/gi, short)
        .trimEnd()
        .split("\n");
    };
    let block = 1;
    chain.answers["eth_blockNumber"] = () => `0x${block.toString(16)}`;
    for (const { name, lines } of [STEPS[0], STEPS[3]]) {
      if (name === "Verify") {
        // The stand-in has no EVM, so this is the deposit that the steps between them make.
        block = 2;
        await run(["dev", "fund", "--address", VAULT, "--amount", "1.5", "--rpc", chain.url]);
      }
      for (const [i, { kind, text }] of lines.entries())
        if (kind === "shell")
          expect(await replay(text)).toEqual(lines.slice(i + 1, i + 3).map((line) => line.text));
    }
  });

  test("impersonate lets the node send for an account, until reset --address", async () => {
    const { url, calls } = await standIn("anvil");
    const on = ["--rpc", url, "--address", STRANGER];
    await runJson(["dev", "impersonate", ...on]);
    const { json: during } = await runJson(["dev", "accounts", "--rpc", url]);
    expect(during.accounts).toContainEqual({ address: STRANGER, balance: "0" });

    await runJson(["dev", "fund", ...on]);
    const { json } = await runJson(["dev", "reset", ...on]);
    expect(json.account).toEqual({ address: STRANGER, balance: "0" });
    const { json: after } = await runJson(["dev", "accounts", "--rpc", url]);
    expect(after.accounts).toHaveLength(ACCOUNTS.length);
    expect(calls.map(({ method }) => method)).not.toContain("anvil_reset");
  });

  test("reset starts the chain over", async () => {
    const { url, calls } = await standIn("anvil");
    await expect(runJson(["dev", "reset", "--rpc", url])).resolves.toMatchObject({
      exitCode: 0,
      json: { ok: true, node: { blockNumber: 0 } },
    });
    expect(calls.map(({ method }) => method)).toContain("anvil_reset");
  });

  test("says how to start a node when there is none", async () => {
    const args = ["dev", "status", "--rpc", "http://127.0.0.1:1"];
    await expect(runJson(args)).resolves.toEqual({
      exitCode: 1,
      json: {
        schemaVersion: 1,
        ok: false,
        error: {
          code: "E_NODE_UNREACHABLE",
          message: "Nothing answers at http://127.0.0.1:1.",
          remediation: expect.stringContaining("anvil"),
          // `fetch` never opens port 1. A made-up reason would send people after a node that runs.
          cause: "bad port",
        },
      },
    });
    const { exitCode, stdout, stderr } = await run(args);
    expect({ exitCode, stdout }).toEqual({ exitCode: 1, stdout: "" });
    expect(stderr).toMatch(
      /^E_NODE_UNREACHABLE: Nothing answers.*\nStart .*\nCaused by: bad port\n$/,
    );
  });

  test("gives up on a node that accepts the connection and says nothing", async () => {
    const node = await standIn("anvil");
    node.answers["web3_clientVersion"] = () => new Promise(() => {});
    const { json } = await runJson(["dev", "status", "--rpc", node.url]);
    expect(json.error).toMatchObject({
      code: "E_NODE_TIMEOUT",
      message: expect.stringContaining("web3_clientVersion"),
    });
  });

  test("gives a reset the time that a fork needs", { timeout: 15_000 }, async () => {
    const node = await standIn("anvil");
    node.answers["anvil_reset"] = () => new Promise((done) => setTimeout(done, 3_200, null));
    await expect(runJson(["dev", "reset", "--rpc", node.url])).resolves.toMatchObject({
      exitCode: 0,
      json: { ok: true },
    });
  });

  test.each([
    ["is not a local node", "other", ["status"], "E_NOT_LOCAL_NODE"],
    ["cannot start over", "hardhat3", ["reset"], "E_RESET_UNSUPPORTED"],
  ] as const)("explains a node that %s", async (_, kind, args, code) => {
    const { url } = await standIn(kind);
    const { exitCode, json } = await runJson(["dev", ...args, "--rpc", url]);
    expect(exitCode).toBe(1);
    expect(json).toMatchObject({ ok: false, error: { code, remediation: expect.any(String) } });
  });

  test("passes on what the node refuses", async () => {
    const node = await standIn("anvil");
    node.answers["anvil_setBalance"] = () => {
      throw Object.assign(new Error("Balance is frozen"), { code: -32_000 });
    };
    const args = ["dev", "fund", "--address", STRANGER, "--rpc", node.url];
    const { json } = await runJson(args);
    expect(json.error).toMatchObject({
      code: "E_RPC_FAILED",
      message: expect.stringContaining("Balance is frozen"),
    });
  });

  test.each([
    ["no command", []],
    ["an unknown command", ["dance"]],
    ["an unknown dev command", ["dev", "explode"]],
    ["an unknown option", ["dev", "status", "--loud"]],
    ["fund without an address", ["dev", "fund"]],
    ["impersonate without an address", ["dev", "impersonate"]],
    ["an address that is none", ["dev", "fund", "--address", "vitalik.eth"]],
    ["an amount that is none", ["dev", "fund", "--address", STRANGER, "--amount", "-1"]],
    ["a URL that is none", ["dev", "status", "--rpc", "localhost"]],
  ])("answers %s with E_USAGE and exit code 2", async (_, args) => {
    const { exitCode, json } = await runJson(args);
    expect(exitCode).toBe(2);
    expect(json).toEqual({
      schemaVersion: 1,
      ok: false,
      error: {
        code: "E_USAGE",
        message: expect.any(String),
        remediation: expect.stringContaining("cropskit --help"),
      },
    });
  });
});

test("--help and --version answer and succeed", async () => {
  const help = await run(["--help"]);
  expect(help).toMatchObject({ exitCode: 0, stdout: expect.stringContaining("cropskit dev") });
  await expect(run(["--version"])).resolves.toMatchObject({
    exitCode: 0,
    stdout: `${CLI.version}\n`,
  });
  await expect(runJson(["--help"])).resolves.toEqual({
    exitCode: 0,
    json: { schemaVersion: 1, ok: true, help: help.stdout.trimEnd() },
  });
  await expect(runJson(["--version"])).resolves.toEqual({
    exitCode: 0,
    json: { schemaVersion: 1, ok: true, version: CLI.version },
  });
});

test.runIf(hasAnvil)("drives a real Anvil from the shell", async () => {
  const { url, stop } = await startAnvil();
  onTestFinished(stop);
  const dev = async (...args: string[]) => (await runJson(["dev", ...args, "--rpc", url])).json;
  expect(await dev("status")).toMatchObject({ ok: true, node: { kind: "anvil", chainId: 31_337 } });
  expect((await dev("accounts")).accounts).toHaveLength(10);
  await dev("impersonate", "--address", STRANGER);
  expect(await dev("fund", "--address", STRANGER, "--amount", "1.5")).toMatchObject({
    account: { address: STRANGER, balance: "1.5" },
  });
  expect((await dev("accounts")).accounts).toContainEqual({ address: STRANGER, balance: "1.5" });
  expect(await dev("reset")).toMatchObject({ ok: true });
  expect((await dev("status", "--address", STRANGER)).account.balance).toBe("0");
});

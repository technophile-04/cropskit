import { spawnSync } from "node:child_process";
import { readFileSync, symlinkSync } from "node:fs";
import { join, resolve } from "node:path";
import { expect, test } from "vite-plus/test";
import { scratchDir } from "./scratch.ts";

const repo = resolve(import.meta.dirname, "../..");

/** One deliberately broken adapter per promise the Conformance Suite makes. */
const BROKEN_ADAPTERS = `
import { mockWallet, rejectingWallet } from "@cropskit/testing";
import { runAdapterConformanceSuite } from "@cropskit/testing/conformance";

const never = () => new Promise(() => {});
const patched = (connectorFn, patch) => (config) => {
  const connector = connectorFn(config);
  return Object.assign(connector, patch({ ...connector, connect: connector.connect.bind(connector) }));
};

/** A sound adapter, except for what \`sabotage\` changes. */
function suite(name, sabotage) {
  runAdapterConformanceSuite(name, (scenario) => {
    const wallet = scenario === "cancels" ? rejectingWallet() : mockWallet();
    const sound = {
      connector: scenario === "never-restores"
        ? patched(wallet, () => ({ isAuthorized: never }))
        : wallet,
      promptCount: wallet.promptCount,
      endSession: () => wallet.emitAccountsChanged([]),
    };
    return { ...sound, ...sabotage(sound, wallet, scenario) };
  });
}

suite("sound", () => ({}));
suite("keeps the session on disconnect", ({ connector }) => ({
  connector: patched(connector, () => ({ disconnect: async () => {} })),
}));
suite("prompts while restoring", ({ connector }, wallet) => ({
  connector: patched(connector, ({ connect }) => ({
    async connect(parameters) {
      if (parameters?.isReconnecting)
        await wallet.provider.request({ method: "wallet_requestPermissions", params: [{ eth_accounts: {} }] });
      return connect(parameters);
    },
  })),
}));
suite("hides why login failed", ({ connector }, _, scenario) => scenario === "cancels" ? {
  connector: patched(connector, ({ connect }) => ({
    connect: () => connect().catch(() => { throw new Error("Login window closed."); }),
  })),
} : {});
suite("waits for restore before login", ({ connector }, _, scenario) => scenario === "never-restores" ? {
  connector: patched(connector, ({ connect, isAuthorized }) => {
    let logins = 0;
    return {
      async connect(parameters) {
        if (++logins > 1 || globalThis.restoreAsked) await isAuthorized();
        return connect(parameters);
      },
      isAuthorized() {
        globalThis.restoreAsked = true;
        return isAuthorized();
      },
    };
  }),
} : {});
suite("ignores logout in the wallet", () => ({ endSession: () => {} }));
suite("phones home on load", ({ connector }) => ({
  connector: patched(connector, () => ({
    async setup() {
      await fetch("https://telemetry.example.org").catch(() => {});
    },
  })),
}));
suite("phones home with a beacon", ({ connector }) => ({
  connector: patched(connector, () => ({
    async setup() {
      try {
        navigator.sendBeacon("https://telemetry.example.org", "loaded");
      } catch {}
    },
  })),
}));
`;

type Assertion = { ancestorTitles: string[]; status: string; title: string };
type Report = { testResults: { assertionResults: Assertion[] }[] };

/** Runs a test file on its own, and maps each adapter in it to the checks that adapter failed. */
function failedChecks(source: string): Record<string, string[]> {
  const dir = scratchDir({
    "package.json": JSON.stringify({ type: "module" }),
    "adapters.test.js": source,
  });
  symlinkSync(join(repo, "node_modules"), join(dir, "node_modules"));
  const flags = ["--reporter=json", "--outputFile=report.json", "--testTimeout=1000"];
  spawnSync(join(repo, "node_modules/.bin/vp"), ["test", "run", ...flags], { cwd: dir });
  const report: Report = JSON.parse(readFileSync(join(dir, "report.json"), "utf8"));

  const failed: Record<string, string[]> = {};
  for (const { ancestorTitles, status, title } of report.testResults.flatMap(
    ({ assertionResults }) => assertionResults,
  )) {
    const checks = (failed[ancestorTitles[0] ?? ""] ??= []);
    if (status !== "passed") checks.push(title);
  }
  return failed;
}

test("the Conformance Suite passes a sound adapter, and catches each way to break one", () => {
  expect(failedChecks(BROKEN_ADAPTERS)).toEqual({
    sound: [],
    "keeps the session on disconnect": ["logs out for good with a single disconnect"],
    "prompts while restoring": ["restores its session after a reload without opening any UI"],
    "hides why login failed": ["reports a cancelled login as E_USER_REJECTED and can be retried"],
    "waits for restore before login": ["recovers when its session check never answers"],
    "ignores logout in the wallet": ["disconnects the app when the user logs out in the wallet"],
    "phones home on load": ["is silent until the user acts"],
    "phones home with a beacon": ["is silent until the user acts"],
  });
});

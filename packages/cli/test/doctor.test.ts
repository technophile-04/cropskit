import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, expect, onTestFinished, test } from "vite-plus/test";
import { run, runJson } from "./run.ts";

const fixtures = resolve(import.meta.dirname, "../../../tests/tarball/fixtures");

/** Real apps that work, which the tarball tests build and connect a wallet in. */
const APPS = {
  next: { layers: ["next"], source: "app", config: "app/wagmi.ts", providers: "app/providers.tsx" },
  vite: { layers: ["vite"], source: "src", config: "src/main.tsx", providers: "src/main.tsx" },
  start: {
    layers: ["start"],
    source: "src",
    config: "src/wagmi.ts",
    providers: "src/routes/__root.tsx",
  },
  walletconnect: {
    layers: ["next", "next-walletconnect"],
    source: "app",
    config: "app/wagmi.ts",
    providers: "app/providers.tsx",
  },
} as const;
type AppName = keyof typeof APPS;

function project(name: AppName) {
  const dir = mkdtempSync(join(tmpdir(), "cropskit-doctor-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const { layers, source } = APPS[name];
  for (const layer of layers) cpSync(join(fixtures, layer), dir, { recursive: true });
  cpSync(join(fixtures, "shared"), join(dir, source), { recursive: true });
  const read = (file: string): string => readFileSync(join(dir, file), "utf8");
  const write = (file: string, content: string): void => {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), content);
  };
  return {
    dir,
    write,
    /** Replaces text that has to be there, so that a test cannot break nothing. */
    edit(file: string, from: string | RegExp, to: string): void {
      const before = read(file);
      const after = before.replace(from, to);
      expect(after, `${String(from)} is not in ${file}`).not.toBe(before);
      write(file, after);
    },
    dependencies(change: Record<string, string | undefined>): void {
      const manifest = JSON.parse(read("package.json"));
      manifest.dependencies = { ...manifest.dependencies, ...change };
      write("package.json", JSON.stringify(manifest));
    },
    /** What doctor finds, as `code file`. */
    async findings(): Promise<string[]> {
      const { json } = await runJson(["doctor", "--cwd", dir]);
      return json.findings.map(
        ({ code, file }: { code: string; file: string }) => `${code} ${file}`,
      );
    },
  };
}
type Project = ReturnType<typeof project>;

describe("cropskit doctor", () => {
  test.each(["next", "vite", "start", "walletconnect"] as const)(
    "finds nothing in the %s app that works",
    async (name) => {
      await expect(runJson(["doctor", "--cwd", project(name).dir])).resolves.toEqual({
        exitCode: 0,
        json: { schemaVersion: 1, ok: true, findings: [] },
      });
    },
  );

  type Break = (app: Project, paths: (typeof APPS)[AppName]) => string[];
  const breaks: Record<string, Break> = {
    "wagmi v2": (app) => {
      app.dependencies({ wagmi: "^2.19.5" });
      return ["D_PEER_VERSION package.json"];
    },
    "React Query v4": (app) => {
      app.dependencies({ "@tanstack/react-query": "~4.36.1" });
      return ["D_PEER_VERSION package.json"];
    },
    "no viem": (app) => {
      app.dependencies({ viem: undefined });
      return ["D_PEER_MISSING package.json"];
    },
    "no React Query": (app) => {
      app.dependencies({ "@tanstack/react-query": undefined });
      return ["D_PEER_MISSING package.json"];
    },
    "a provider that reconnects by itself": (app, { providers }) => {
      app.edit(providers, " reconnectOnMount={false}", "");
      return [`D_RECONNECT_ON_MOUNT ${providers}`];
    },
    "a provider told to reconnect": (app, { providers }) => {
      app.edit(providers, "reconnectOnMount={false}", "reconnectOnMount");
      return [`D_RECONNECT_ON_MOUNT ${providers}`];
    },
    "a config without ssr": (app, { config }) => {
      app.edit(config, "ssr: true,", "");
      return [`D_SSR_FLAG ${config}`];
    },
    "a config with ssr: false": (app, { config }) => {
      app.edit(config, "ssr: true,", "ssr: false,");
      return [`D_SSR_FLAG ${config}`];
    },
    "RainbowKit still installed": (app) => {
      app.dependencies({ "@rainbow-me/rainbowkit": "2.2.11" });
      return ["D_LEFTOVER_PACKAGE package.json"];
    },
    "RainbowKit's workaround still installed": (app) => {
      app.dependencies({ "@react-native-async-storage/async-storage": "^2.2.0" });
      return ["D_LEFTOVER_PACKAGE package.json"];
    },
    "RainbowKit still imported": (app, { source, providers }) => {
      app.edit(providers, "import ", 'import "@rainbow-me/rainbowkit/styles.css";\nimport ');
      app.write(`${source}/old.tsx`, 'export { ConnectButton } from "@rainbow-me/rainbowkit";');
      return [`D_LEFTOVER_IMPORT ${source}/old.tsx`, `D_LEFTOVER_IMPORT ${providers}`];
    },
    "the WalletConnect SDK loaded with the config": (app, { config }) => {
      app.edit(config, "import ", 'import Sdk from "@walletconnect/universal-provider";\nimport ');
      return [`D_EAGER_WALLETCONNECT ${config}`];
    },
    "a second connector for the same extension": (app, { config }) => {
      app.edit(config, /connectors: \[/, 'connectors: [injected({ target: "metaMask" }), ');
      return [`D_DUPLICATE_INJECTED ${config}`];
    },
    "a MetaMask connector next to the extension": (app, { config }) => {
      app.edit(config, "import ", 'import { metaMask } from "wagmi/connectors";\nimport ');
      app.edit(config, /connectors: \[/, "connectors: [metaMask(), ");
      return [`D_DUPLICATE_INJECTED ${config}`];
    },
    "the kit without its stylesheet": (app, { source }) => {
      app.edit(`${source}/wallet.tsx`, 'import "@cropskit/ui/styles.css";\n', "");
      return [`D_STYLES_MISSING ${source}/wallet.tsx`];
    },
    "a reset outside every layer": (app, { source }) => {
      app.write(`${source}/app.css`, "@media all { a, * { margin: 0; padding: 0 } }");
      return [`D_STYLES_OVERRIDDEN ${source}/app.css`];
    },
    "Tailwind without a place for the kit's layer": (app, { source }) => {
      app.write(`${source}/app.css`, '@import "tailwindcss";');
      return [`D_LAYER_ORDER ${source}/app.css`];
    },
    "the kit's layer before the reset of Tailwind": (app, { source }) => {
      app.write(`${source}/app.css`, '@layer cropskit, theme, base;\n@import "tailwindcss";');
      return [`D_LAYER_ORDER ${source}/app.css`];
    },
    "a policy that lets every inline script run": (app) => {
      app.write(
        "next.config.ts",
        `const dev = false;
export const csp = \`default-src 'self'; script-src 'self' 'unsafe-inline'\${dev ? " 'unsafe-eval'" : ""};\`;`,
      );
      return ["D_CSP_UNSAFE_INLINE next.config.ts"];
    },
    "a file that does not parse": (app, { source }) => {
      app.write(`${source}/broken.ts`, 'import { createConfig } from "wagmi";\nconst = ;');
      return [`D_UNREADABLE ${source}/broken.ts`];
    },
  };
  describe.each(["next", "vite"] as const)("in the %s app", (name) => {
    test.each(Object.keys(breaks))("finds %s, and nothing else", async (label) => {
      const app = project(name);
      const expected = breaks[label]?.(app, APPS[name]) ?? [];
      expect((await app.findings()).toSorted()).toEqual(expected.toSorted());
    });
  });

  test("finds the browser part of core in files that a server runs, in an app with a server", async () => {
    const [next, vite] = [project("next"), project("vite")];
    next.edit("app/wagmi.ts", "@cropskit/core/config", "@cropskit/core");
    next.edit("app/page.tsx", "@cropskit/core/config", "@cropskit/core");
    vite.edit("src/main.tsx", "@cropskit/core/config", "@cropskit/core");
    // Client components may use all of core, and so may helpers that they import.
    next.write("app/label.ts", 'export { projectWalletState } from "@cropskit/core";');
    await expect(next.findings()).resolves.toEqual([
      "D_SERVER_IMPORT app/page.tsx",
      "D_SERVER_IMPORT app/wagmi.ts",
    ]);
    await expect(vite.findings()).resolves.toEqual([]);
  });

  test("believes the installed version more than the range in package.json", async () => {
    const app = project("vite");
    app.dependencies({ wagmi: "latest" });
    await expect(app.findings()).resolves.toEqual([]);
    app.write("node_modules/wagmi/package.json", '{ "name": "wagmi", "version": "2.19.5" }');
    const { exitCode, json } = await runJson(["doctor", "--cwd", app.dir]);
    expect(exitCode).toBe(1);
    expect(json).toEqual({
      schemaVersion: 1,
      ok: false,
      findings: [
        {
          code: "D_PEER_VERSION",
          severity: "error",
          file: "package.json",
          message: "wagmi 2.19.5 is installed, and cropskit needs version 3.",
          fix: "Run `pnpm add wagmi@^3`.",
        },
      ],
    });
  });

  test("is not fooled by comments, strings, types, spreads or other providers", async () => {
    const app = project("next");
    app.write(
      "app/fine.tsx",
      `// import "@rainbow-me/rainbowkit";
import type { SignClient } from "@walletconnect/sign-client";
import { createConfig as create, http, WagmiProvider as Provider } from "wagmi";
import { mainnet } from "wagmi/chains";
import { WagmiProvider } from "@privy-io/wagmi";
import { shared } from "./shared";
export type Client = SignClient;
export const text = "<WagmiProvider> of @rainbow-me/rainbowkit don't";
export const config = create({ chains: [mainnet], transports: { 1: http() }, ...shared });
export const Vendor = () => <WagmiProvider config={config}>Don't</WagmiProvider>;
export const Ours = (props) => <Provider config={config} {...props} />;`,
    );
    app.write("app/pairing.ts", 'export * from "@walletconnect/universal-provider";');
    app.write("app/lazy.ts", 'export const load = () => import("./pairing");');
    app.write("node_modules/x/index.js", 'import "@rainbow-me/rainbowkit";');
    app.write(".next/server/x.js", 'import "@rainbow-me/rainbowkit";');
    await expect(app.findings()).resolves.toEqual([]);
  });

  test("follows connectors that are listed next to the config, and stylesheets in CSS", async () => {
    const app = project("vite");
    app.edit("src/main.tsx", "connectors: [injected()]", "connectors");
    app.edit(
      "src/main.tsx",
      "const config =",
      "const connectors = [injected(), injected()];\nconst config =",
    );
    app.edit("src/wallet.tsx", 'import "@cropskit/ui/styles.css";\n', 'import "./app.css";\n');
    app.write("src/app.css", '@import "@cropskit/ui/styles.css";');
    await expect(app.findings()).resolves.toEqual(["D_DUPLICATE_INJECTED src/main.tsx"]);
  });

  test("leaves styles and policies alone that do the kit no harm", async () => {
    const app = project("next");
    app.write(
      "app/app.css",
      `/* * { margin: 0 } */
@layer theme, base, cropskit, components, utilities;
@import "tailwindcss";
@import "./reset.css" layer(base);
* { box-sizing: border-box; }
@layer base { *, ::before { margin: 0; } }
.card > * { margin: 0; }
.quote::before { content: "* { margin: 0 }"; }
@media (prefers-reduced-motion) { * { animation: none; } }`,
    );
    app.write("app/reset.css", "* { margin: 0; }");
    app.write(
      "proxy.ts",
      `export const csp = (nonce) => [
  \`script-src 'self' 'nonce-\${nonce}' 'unsafe-inline'\`,
  "script-src 'strict-dynamic' 'nonce-abc' 'unsafe-inline'",
  "script-src 'self'; style-src 'self' 'unsafe-inline'",
];
// script-src 'unsafe-inline'`,
    );
    await expect(app.findings()).resolves.toEqual([]);
  });

  test("does not judge the styles of an app that does not use the kit", async () => {
    const app = project("vite");
    app.write("src/wallet.tsx", "export const Wallet = () => null;");
    app.write("src/app.css", '@import "tailwindcss";\n* { margin: 0 }');
    await expect(app.findings()).resolves.toEqual([]);
  });

  test("warnings alone do not fail", async () => {
    const app = project("vite");
    app.edit("src/main.tsx", "[injected()]", "[injected(), injected()]");
    await expect(runJson(["doctor", "--cwd", app.dir])).resolves.toMatchObject({
      exitCode: 0,
      json: { ok: true, findings: [{ severity: "warning" }] },
    });
  });

  test("tells people the same in words", async () => {
    const app = project("vite");
    app.edit("src/main.tsx", "ssr: true,", "");
    const { exitCode, stdout } = await run(["doctor"], { cwd: app.dir });
    expect(exitCode).toBe(1);
    expect(stdout).toMatch(/^✗ D_SSR_FLAG src\/main\.tsx\n {2}.+\n {2}Fix: .*`ssr: true`/);
    app.edit("src/main.tsx", "transports:", "ssr: true, transports:");
    await expect(run(["doctor"], { cwd: app.dir })).resolves.toMatchObject({
      exitCode: 0,
      stdout: "✓ No problems found.\n",
    });
  });

  test("does not ask an app without React for React", async () => {
    const app = project("vite");
    app.write("package.json", '{ "dependencies": { "@wagmi/core": "^2.22.1", "viem": "^2" } }');
    for (const file of ["src/main.tsx", "src/wallet.tsx"]) app.write(file, "");
    await expect(runJson(["doctor", "--cwd", app.dir])).resolves.toMatchObject({
      json: { findings: [{ message: expect.stringMatching(/^@wagmi\/core \^2.22.1 .* 3\.$/) }] },
    });
  });

  test("needs a project to look at", async () => {
    const { exitCode, json } = await runJson(["doctor", "--cwd", tmpdir()]);
    expect(exitCode).toBe(1);
    expect(json.error).toMatchObject({ code: "E_NOT_A_PROJECT" });
  });

  test.each([
    ["package.json", "{ oops"],
    ["package.json", "null"],
    ["node_modules/wagmi/package.json", ""],
  ])("names a %s that says %j, which is no manifest", async (file, content) => {
    const app = project("vite");
    app.write(file, content);
    const { exitCode, json } = await runJson(["doctor", "--cwd", app.dir]);
    expect(exitCode).toBe(1);
    expect(json).toMatchObject({
      ok: false,
      error: { code: "E_MANIFEST_INVALID", message: expect.stringContaining(join(app.dir, file)) },
    });
  });

  test("stays JSON when something fails that nobody thought of", async () => {
    const app = project("vite");
    chmodSync(join(app.dir, "src"), 0);
    onTestFinished(() => chmodSync(join(app.dir, "src"), 0o755));
    const { exitCode, json } = await runJson(["doctor", "--cwd", app.dir]);
    expect(exitCode).toBe(1);
    expect(json).toMatchObject({
      ok: false,
      error: { code: "E_UNEXPECTED", message: expect.stringContaining("EACCES") },
    });
  });
});

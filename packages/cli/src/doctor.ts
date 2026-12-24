import type { Outcome } from "./outcome.ts";
import { openProject, type Project } from "./project.ts";
import { moduleName, readSources, type Source } from "./source.ts";

export type Finding = {
  code: `D_${string}`;
  /** An `error` breaks wallets for users. A `warning` is a rough edge. */
  severity: "error" | "warning";
  /** Relative to the project. */
  file: string;
  message: string;
  fix: string;
};

/** The major version that cropskit needs of each package. */
const PEERS: Record<string, number> = { wagmi: 3, viem: 2, "@tanstack/react-query": 5, react: 19 };
/** The same for an app that uses only `@cropskit/core`, without React. */
const CORE_PEERS: Record<string, number> = { "@wagmi/core": 3, viem: 2 };
const LEFTOVERS: Record<string, string> = {
  "@rainbow-me/rainbowkit": "RainbowKit 2 needs wagmi v2, and keeps a wallet list of its own.",
  "@react-native-async-storage/async-storage":
    "Web apps only had this to silence a warning of the MetaMask SDK that came with RainbowKit.",
};
/** What Next.js calls in the app directory, on the server unless it says "use client". */
const NEXT_ENTRY =
  /(?:^|\/)app\/(?:.+\/)?(?:page|layout|template|loading|not-found|default|route)\.[jt]sx?$/;
const SERVER_FRAMEWORKS = ["next", "@tanstack/react-start", "@react-router/node", "waku", "astro"];

/** The highest major that a version or range such as `^2 || ^3` allows. Tags and paths have none. */
function majorOf(range: string): number | undefined {
  if (!/^[\d^~>=<v]/.test(range)) return undefined;
  const majors = range.split("||").map((part) => Number(/\d+/.exec(part)?.[0]));
  return Math.max(...majors);
}

function checkPackages(project: Project): Finding[] {
  const file = "package.json";
  const findings: Finding[] = [];
  const { wagmi, react, "@wagmi/core": core } = project.dependencies;
  const peers = core && !wagmi && !react ? CORE_PEERS : PEERS;
  for (const [name, needed] of Object.entries(peers)) {
    const installed = project.installed(name);
    const range = project.dependencies[name];
    const fix = `Run \`${project.addCommand([`${name}@^${needed}`]).join(" ")}\`.`;
    if (installed === undefined && range === undefined) {
      const message = `${name} is missing. cropskit works on top of it.`;
      findings.push({ code: "D_PEER_MISSING", severity: "error", file, message, fix });
      continue;
    }
    const major = majorOf(installed ?? range ?? "");
    if (major === undefined || major === needed) continue;
    const message = `${name} ${installed ?? range} is installed, and cropskit needs version ${needed}.`;
    findings.push({ code: "D_PEER_VERSION", severity: "error", file, message, fix });
  }
  for (const [name, message] of Object.entries(LEFTOVERS))
    if (project.dependencies[name] !== undefined)
      findings.push({
        code: "D_LEFTOVER_PACKAGE",
        severity: "warning",
        file,
        message: `${name} is still installed. ${message}`,
        fix: `Run \`${project.removeCommand(name).join(" ")}\`.`,
      });
  return findings;
}

function checkSource(source: Source, hasServer: boolean): Finding[] {
  const { file, configs, providers, imports } = source;
  if (source.isUnreadable)
    return [
      {
        code: "D_UNREADABLE",
        severity: "warning",
        file,
        message: "This file has a syntax error, so nothing in it was checked.",
        fix: "Fix the syntax error, then run this again.",
      },
    ];
  const findings: Finding[] = [];
  const report = (code: Finding["code"], severity: Finding["severity"]) =>
    function because(message: string, fix: string): void {
      findings.push({ code, severity, file, message, fix });
    };

  if (providers.some(({ reconnects }) => reconnects))
    report("D_RECONNECT_ON_MOUNT", "error")(
      "This <WagmiProvider> reopens every wallet that ever approved the site, and waits forever for one that hangs.",
      "Add `reconnectOnMount={false}` to it. `useWallet` and `<CropsKitSession />` restore the last-used wallet.",
    );
  if (configs.some(({ hasSsr }) => !hasSsr))
    report("D_SSR_FLAG", "error")(
      "Without `ssr: true`, wagmi drops the connected wallet when <WagmiProvider> renders again, also in apps without a server.",
      "Add `ssr: true` to the options of `createConfig`.",
    );
  if (configs.some(({ extensionConnectors }) => extensionConnectors > 1))
    report("D_DUPLICATE_INJECTED", "warning")(
      "These connectors reach the same browser extension, so it can be listed twice.",
      "Keep a single `injected()`. Extensions announce themselves (EIP-6963), and need no connector.",
    );
  if (imports.some((from) => from.startsWith("@rainbow-me/rainbowkit")))
    report("D_LEFTOVER_IMPORT", "error")(
      "This file still uses RainbowKit.",
      "Follow skills/migrate-rainbowkit/SKILL.md in the @cropskit/cli package. `ConnectButton` from @cropskit/ui replaces the button.",
    );
  if (!source.isLazy && imports.some((from) => /^@(?:walletconnect|reown)\//.test(from)))
    report("D_EAGER_WALLETCONNECT", "error")(
      "This loads the WalletConnect SDK for every visitor, and it uses `indexedDB`, which a server does not have.",
      "Use `walletConnectWallet` from @cropskit/walletconnect, which loads it when a user asks for it.",
    );
  if (source.allowsInlineScripts)
    report("D_CSP_UNSAFE_INLINE", "warning")(
      "This Content Security Policy runs every inline script, so injected code could ask the wallets of your users to sign.",
      "Take 'unsafe-inline' out of `script-src` and use a nonce or hashes. cropskit needs no exception.",
    );
  const runsOnServer = hasServer && !source.isClient;
  if (runsOnServer && (configs.length > 0 || NEXT_ENTRY.test(file)))
    if (imports.includes("@cropskit/core"))
      report("D_SERVER_IMPORT", "warning")(
        "The server runs this file, and `@cropskit/core` has the functions that act on a user's wallet.",
        "Import from `@cropskit/core/config` here, which is for servers and config files.",
      );
  return findings;
}

/** All rules of `@cropskit/ui` are in one layer, so any rule outside a layer wins over them. */
function checkLayers(sources: readonly Source[]): Finding[] {
  const layered = new Set(sources.flatMap((source) => source.layered.map(moduleName)));
  const resets = sources.filter(
    ({ file, hasOpenReset }) => hasOpenReset && !layered.has(moduleName(file)),
  );
  const tailwind = sources.find(({ imports }) => imports.includes("tailwindcss"));
  // A stylesheet that imports the kit itself, after Tailwind, has them in the right order.
  const isOrdered = sources.some(
    ({ imports, ordersLayers }) =>
      ordersLayers ||
      (imports.includes("tailwindcss") &&
        imports.indexOf("@cropskit/ui/styles.css") > imports.indexOf("tailwindcss")),
  );
  return [
    ...resets.map(({ file }) => ({
      code: "D_STYLES_OVERRIDDEN" as const,
      severity: "warning" as const,
      file,
      message: "This `*` rule is in no layer, so it also wins over the styles of @cropskit/ui.",
      fix: "Put it in a layer that comes first: `@layer reset, cropskit;` and `@layer reset { * { … } }`.",
    })),
    ...(tailwind && !isOrdered
      ? [
          {
            code: "D_LAYER_ORDER" as const,
            severity: "warning" as const,
            file: tailwind.file,
            message: "The reset of Tailwind can win over the styles of @cropskit/ui.",
            fix: "Put `@layer theme, base, cropskit, components, utilities;` above the import of Tailwind.",
          },
        ]
      : []),
  ];
}

function checkStyles(sources: readonly Source[]): Finding[] {
  if (sources.some(({ imports }) => imports.includes("@cropskit/ui/styles.css")))
    return checkLayers(sources);
  const user = sources.find(({ imports }) => imports.some((from) => /^@cropskit\/ui\b/.test(from)));
  if (!user) return [];
  return [
    {
      code: "D_STYLES_MISSING",
      severity: "error",
      file: user.file,
      message:
        "@cropskit/ui is used here, but nothing imports its stylesheet, so it has no styles.",
      fix: 'Add `import "@cropskit/ui/styles.css";` once, for example here or in the root layout.',
    },
  ];
}

/** `cropskit doctor`: finds what is wrong with an app's wallet setup, without running it. */
export function doctor(cwd: string): Outcome {
  const project = openProject(cwd);
  const sources = readSources(project.dir);
  const hasServer = SERVER_FRAMEWORKS.some((name) => name in project.dependencies);
  const findings = [
    ...checkPackages(project),
    ...sources.flatMap((source) => checkSource(source, hasServer)),
    ...checkStyles(sources),
  ];
  return {
    ok: findings.every(({ severity }) => severity !== "error"),
    data: { findings },
    text:
      findings.length === 0
        ? ["✓ No problems found."]
        : findings.map(
            ({ code, severity, file, message, fix }) =>
              `${severity === "error" ? "✗" : "!"} ${code} ${file}\n  ${message}\n  Fix: ${fix}`,
          ),
  };
}

import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";
import type { OnFinished } from "../tests/tarball/browser.ts";
import { vendorSdks } from "../tests/tarball/pack.ts";
import {
  type App,
  applyDiff,
  connect,
  type Finding,
  type Lab,
  openLab,
  snippets,
} from "./harness.ts";

// What a coding agent does with cropskit, step by step, using only what the commands print and the
// guides say. The steps are fixed, so that a failure is ours and not the model's.

let lab: Lab;
beforeAll(async () => {
  lab = await openLab();
});
// Without a lab if it could not open. It then cleaned up after itself.
afterAll(() => lab?.close());

/** Follows `cropskit add ui` in an app that has no wallet code yet. */
async function addKit(app: App): Promise<void> {
  const { setup, wiring } = await app.cropskit("add", "ui");
  await app.write("src/providers.tsx", setup);
  await app.write("src/header.tsx", wiring);
  await app.write(
    "src/app.tsx",
    `import { Header } from "./header";
import { Providers } from "./providers";

export function App() {
  return (
    <Providers>
      <Header />
    </Providers>
  );
}
`,
  );
}

const codesOf = (findings: Finding[]): string[] => findings.map(({ code }) => code).toSorted();

/** What the `fix` of each finding asks for, done to the file it names. */
const EDITS: Record<string, (source: string) => string> = {
  D_RECONNECT_ON_MOUNT: (source) =>
    source.replace(/<WagmiProvider\b([^>]*)>/, "<WagmiProvider$1 reconnectOnMount={false}>"),
  D_SSR_FLAG: (source) => source.replace("createConfig({", "createConfig({\n  ssr: true,"),
  D_DUPLICATE_INJECTED: (source) => source.replace(/, injected\(\{.*?\}\)/, ""),
  D_SERVER_IMPORT: (source) => source.replace('"@cropskit/core"', '"@cropskit/core/config"'),
  D_STYLES_MISSING: (source) =>
    source.replace(/^import /m, 'import "@cropskit/ui/styles.css";\nimport '),
};

async function follow(app: App, { code, file, fix }: Finding): Promise<void> {
  const [, command] = /^Run `pnpm (.+)`\.$/.exec(fix) ?? [];
  if (command) return app.pnpm(...command.split(" "));
  const change = EDITS[code];
  if (!change) throw new Error(`No edit for ${code}: ${fix}`);
  return app.edit(file, change);
}

describe.concurrent("an agent can", () => {
  test("install cropskit in an app without wallets, and connect one", async ({
    onTestFinished,
  }) => {
    const app = await lab.createApp("install", "vite");
    await addKit(app);
    expect(await app.cropskit("doctor")).toMatchObject({ ok: true, findings: [] });
    await app.build();
    expect(vendorSdks(await app.packages())).toEqual([]);

    const opened = await lab.open(app, onTestFinished);
    await opened.page.getByRole("button", { name: "Connect wallet" }).waitFor();
    expect(opened.complaints).toEqual([]);
    await connect(opened);
  });

  test.for([
    { adapter: "walletconnect", vendor: "@walletconnect", isListed: true },
    { adapter: "safe", vendor: "@safe-global", isListed: false },
  ])(
    "add the $adapter adapter and get no other vendor",
    async ({ adapter, vendor, isListed }, { onTestFinished }) => {
      const app = await lab.createApp(adapter, "vite");
      await addKit(app);
      const { wiring } = await app.cropskit("add", adapter);
      await app.write("src/wagmi.ts", wiring);
      await app.edit("src/providers.tsx", (source) =>
        source
          .replace("const [config] = useState(createAppConfig);", "")
          .replace(/\/\/ Keep this.*?^}\n/ms, 'import { config } from "./wagmi";\n'),
      );
      expect(await app.cropskit("doctor")).toMatchObject({ ok: true, findings: [] });
      await app.build();
      const vendors = vendorSdks(await app.packages());
      expect(vendors).not.toEqual([]);
      expect(vendors.filter((name) => !name.startsWith(vendor))).toEqual([]);

      const opened = await lab.open(app, onTestFinished);
      const { page, complaints } = opened;
      await page.getByRole("button", { name: "Connect wallet" }).click();
      const options = page.getByRole("dialog").locator("[data-slot$=-option]");
      await options.first().waitFor();
      expect(await options.count()).toBe(isListed ? 2 : 1);
      // The vendor hears of the visitor once they ask for it, and not before.
      expect(complaints).toEqual([]);
      await page.reload();
      await connect(opened);
    },
  );

  test("restyle the kit with three CSS variables", async ({ expect: check, onTestFinished }) => {
    const app = await lab.createApp("theme", "vite");
    await addKit(app);
    await app.write(
      "src/theme.css",
      `:root {
  --cropskit-primary: rgb(1, 2, 3);
  --cropskit-primary-foreground: rgb(250, 251, 252);
  --cropskit-radius: 0px;
}
`,
    );
    await app.edit("src/app.tsx", (source) => `import "./theme.css";\n${source}`);
    await app.build();

    const { page } = await lab.open(app, onTestFinished);
    const button = page.getByRole("button", { name: "Connect wallet" });
    await check
      .poll(() =>
        button.evaluate((node) => {
          const { backgroundColor, color, borderRadius } = getComputedStyle(node);
          return { backgroundColor, color, borderRadius };
        }),
      )
      .toEqual({
        backgroundColor: "rgb(1, 2, 3)",
        color: "rgb(250, 251, 252)",
        borderRadius: "0px",
      });
  });

  test.for([
    {
      framework: "Vite",
      // It builds. Nobody hears of a problem but the visitor, whose wallet connects without asking.
      builds: true,
      fixtures: ["vite", "vite-broken"],
      codes: [
        "D_DUPLICATE_INJECTED",
        "D_PEER_VERSION",
        "D_RECONNECT_ON_MOUNT",
        "D_SSR_FLAG",
        "D_STYLES_MISSING",
      ],
    },
    {
      framework: "Next.js 16",
      builds: false,
      fixtures: ["next-broken"],
      codes: [
        "D_PEER_MISSING",
        "D_RECONNECT_ON_MOUNT",
        "D_SERVER_IMPORT",
        "D_SSR_FLAG",
        "D_STYLES_MISSING",
      ],
    },
  ])(
    "repair a broken $framework app with nothing but doctor",
    async ({ framework, builds, fixtures, codes }, { expect: check, onTestFinished }) => {
      const app = await lab.createApp(`broken-${framework.split(/\W/)[0]}`, ...fixtures);
      const before = await app.cropskit("doctor");
      expect(before.ok).toBe(false);
      expect(codesOf(before.findings)).toEqual(codes);
      if (builds) {
        await app.build();
        const closers: Parameters<OnFinished>[0][] = [];
        const { page } = await lab.open(app, (close) => void closers.push(close));
        await page.locator("[data-slot=connect-button][data-state=connected]").waitFor();
        for (const close of closers) await close();
      } else await expect(app.build()).rejects.toThrow();

      for (const finding of before.findings) await follow(app, finding);
      expect(await app.cropskit("doctor")).toMatchObject({ ok: true, findings: [] });
      await app.build();
      const opened = await lab.open(app, onTestFinished);
      const button = opened.page.locator("[data-slot=connect-button][data-state=disconnected]");
      await check
        .poll(() => button.evaluate((node) => getComputedStyle(node).backgroundColor))
        .toBe("rgb(80, 68, 200)");
      await connect(opened);
      expect(opened.complaints).toEqual([]);
    },
  );

  test("migrate from RainbowKit with the skill", async ({ onTestFinished }) => {
    const app = await lab.createApp("rainbowkit", "vite", "rainbowkit");
    const before = await app.cropskit("doctor");
    expect(codesOf(before.findings)).toContain("D_LEFTOVER_PACKAGE");
    expect(codesOf(before.findings)).toContain("D_LEFTOVER_IMPORT");

    const skill = await lab.readSkill("migrate-rainbowkit");
    const [search = "", install = ""] = snippets(skill, "sh");
    expect((await lab.shell(app, search)).split("\n").length).toBeGreaterThan(5);

    // Step 2, with this app's package manager.
    for (const line of install.trim().split("\n")) {
      const [program, ...args] = line.replace(/#.*/, "").trim().split(/\s+/);
      if (program === "npx") await app.cropskit(...args.slice(1));
      else await app.pnpm(...args.map((arg) => (arg === "uninstall" ? "remove" : arg)));
    }

    // Steps 3 and 4, with the code of the skill itself.
    const [diff = ""] = snippets(skill, "diff");
    const [walletButton = ""] = snippets(skill, "tsx");
    await app.edit("src/providers.tsx", (source) => applyDiff(source, diff));
    await app.write("src/wallet-button.tsx", walletButton);
    await app.edit("src/app.tsx", (source) =>
      source
        .replace('"@rainbow-me/rainbowkit";', '"@cropskit/ui";\nimport "@cropskit/ui/styles.css";')
        .replaceAll("useAccount", "useConnection"),
    );

    // Step 5.
    expect(await app.cropskit("doctor")).toMatchObject({ ok: true, findings: [] });
    expect(await lab.shell(app, search)).toBe("");
    expect((await app.packages()).filter((name) => /rainbow/i.test(name))).toEqual([]);
    await app.build();
    const opened = await lab.open(app, onTestFinished);
    await connect(opened);
    await opened.page.getByRole("button", { name: /^0x[\da-f]{40}$/i }).waitFor();
    expect(opened.complaints).toEqual([]);
  });
});

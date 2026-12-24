/**
 * Tries the playground in a real, running browser (Ardia), with the wallet extensions that its
 * user has. It reads which wallets announce themselves and never clicks one: what gets clicked
 * after that is simulated. Every tab it opens it also closes.
 * Usage: node scripts/verify-ardia.mjs. Without Ardia it says so and passes.
 */
import { execFile } from "node:child_process";
import { copyFile, mkdir, readFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { createServer } from "vite-plus";

const run = promisify(execFile);
const output = resolve(import.meta.dirname, "../.artifacts/ardia");
const ORIGIN = "http://127.0.0.1:5197";
/** What `ardia` exits with when the browser is not running. */
const UNREACHABLE = 2;

const sorted = (names) => names.toSorted((a, b) => a.localeCompare(b)).join("\n");

/** Runs inside Ardia, as text: nothing from this file is in reach but `origin`. */
async function drive(origin) {
  /* global withTab */
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- the outer scope stays behind
  const slot = (page, name) => page.locator(`[data-slot="${name}"]`).first();
  const patient = { timeout: 8_000 };
  const gone = (page, name) => slot(page, name).waitFor({ state: "hidden", ...patient });
  const shots = {};
  const checks = {};
  const shoot = async (page, name) => {
    await page.waitForTimeout(500);
    shots[name] = (await page.screenshot({ format: "png" })).path;
  };
  const open = (query, look) => withTab(`${origin}/preview.html?${query}`, look);

  const wallets = await open("real", async (page) => {
    await slot(page, "connect-button").click();
    await slot(page, "connect-modal").waitFor(patient);
    await shoot(page, "real-wallets");
    return page.evaluate(async () => {
      // Asked for here once more, so that the kit is not the only witness.
      const announced = new Set();
      const note = (event) => announced.add(event.detail.info.name);
      window.addEventListener("eip6963:announceProvider", note);
      window.dispatchEvent(new Event("eip6963:requestProvider"));
      await new Promise((done) => setTimeout(done, 500));
      window.removeEventListener("eip6963:announceProvider", note);
      const options = [...document.querySelectorAll('[data-slot="wallet-option"]')];
      return {
        announced: [...announced],
        shown: options.map(
          (option) => option.querySelector('[data-slot="wallet-name"]').textContent,
        ),
        brokenIcons: options.filter((option) => {
          const image = option.querySelector("img");
          return image !== null && image.naturalWidth === 0;
        }).length,
      };
    });
  });

  const clicks = [
    open("scenario=connect", async (page) => {
      await slot(page, "wallet-option").click(patient);
      await slot(page, "chain-badge").waitFor(patient);
      await gone(page, "connect-modal");
      checks["a click on a wallet connects"] = true;
      await shoot(page, "connected");
      await slot(page, "connect-button").click();
      await slot(page, "account-popover").waitFor(patient);
      await shoot(page, "account");
      await slot(page, "disconnect").click();
      await page.waitForText('[data-slot="connect-button"]', "Connect wallet");
      await gone(page, "account-popover");
      checks["one click disconnects"] = true;
    }),
    open("scenario=pending", async (page) => {
      await slot(page, "choose-wallet").waitFor(patient);
      await shoot(page, "pending");
      await slot(page, "choose-wallet").click();
      await slot(page, "wallet-option").click(patient);
      checks["another wallet can be chosen while one hangs"] = true;
      await slot(page, "cancel").click(patient);
      await gone(page, "connect-modal");
      checks["cancel closes the dialog"] = true;
    }),
    open("scenario=qr", async (page) => {
      await slot(page, "pairing-qr").waitFor(patient);
      checks["pairing shows a code"] = true;
      await shoot(page, "qr");
    }),
    open("scenario=network", async (page) => {
      await slot(page, "switch").waitFor(patient);
      await shoot(page, "wrong-network");
      await slot(page, "switch").click();
      await gone(page, "switch");
      checks["one click switches network"] = true;
      await shoot(page, "right-network");
    }),
  ];
  await Promise.all(clicks);
  return { wallets, checks, shots };
}

try {
  await run("ardia", ["browse", "tab", "list"]);
} catch (error) {
  if (error.code !== UNREACHABLE && error.code !== "ENOENT") throw error;
  console.log("- skipped: Ardia is not installed or not running, so nothing was verified");
  process.exit();
}
await mkdir(output, { recursive: true });
const server = await createServer({
  root: resolve(import.meta.dirname, "../apps/playground"),
  server: { host: "127.0.0.1", port: 5197, strictPort: true },
  // Of its own, so that it does not disturb a playground that is already running.
  cacheDir: "node_modules/.vite-ardia",
  logLevel: "error",
});
const answer = resolve(output, "result.json");
try {
  await server.listen();
  await rm(answer, { force: true });
  const code = `return await (${drive.toString()})(${JSON.stringify(ORIGIN)})`;
  await run("ardia", [
    "browse",
    "script",
    "--close",
    "--timeout",
    "50s",
    "--out",
    answer,
    "-e",
    code,
  ]);
  const { wallets, checks, shots } = JSON.parse(await readFile(answer, "utf8"));
  for (const [name, path] of Object.entries(shots))
    await copyFile(path, resolve(output, `${name}.png`));

  const { announced, shown, brokenIcons } = wallets;
  checks["every wallet that announced itself has one row, and no other does"] =
    sorted(announced) === sorted(shown);
  checks["every wallet's icon loads"] = brokenIcons === 0;
  for (const [name, isOk] of Object.entries(checks)) console.log(`${isOk ? "✓" : "✗"} ${name}`);
  console.log(`announced: ${announced.join(", ") || "none, so discovery was not tested"}`);
  console.log(`shown: ${shown.join(", ") || "none"}\nscreenshots in ${output}`);
  if (Object.values(checks).includes(false)) process.exitCode = 1;
} catch (error) {
  // Its message repeats the whole script. What Ardia said is the part to read.
  console.error(error.stderr || error);
  process.exitCode = 1;
} finally {
  await server.close();
}

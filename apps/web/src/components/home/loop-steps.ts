/** The account that the homepage impersonates, and the contract that it pays into. */
export const ACCOUNT = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
export const VAULT = "0x5FbDB2315678afecb367f032d93F642f64180aa3";
const TRANSACTION = "0x4586d5a09e91952c9d0de709c99b29e165b707b628776701b0c7a1257fde1b78";

export const short = (hex: string): string => `${hex.slice(0, 6)}…${hex.slice(-4)}`;

type Line = { kind: "shell" | "code" | "output"; text: string };
type Step = { name: string; title: string; source: string; ms: number; lines: readonly Line[] };

const shell = (text: string): Line => ({ kind: "shell", text });
const code = (text: string): Line => ({ kind: "code", text });
const output = (text: string): Line => ({ kind: "output", text });
const node = (block: number): Line =>
  output(`anvil at http://127.0.0.1:8545, chain 31337, block ${block}`);

/**
 * One run of the loop, recorded on Anvil with a contract that takes deposits.
 * `tests/integration/cli-dev.test.ts` fails when the CLI prints something else.
 */
export const STEPS = [
  {
    name: "Impersonate",
    title: "Impersonate and fund an account",
    source: "Terminal",
    ms: 3600,
    lines: [
      shell(`cropskit dev impersonate --address ${short(ACCOUNT)}`),
      node(1),
      output(`${short(ACCOUNT)}  0 ETH`),
      shell(`cropskit dev fund --address ${short(ACCOUNT)}`),
      node(1),
      output(`${short(ACCOUNT)}  10 ETH`),
    ],
  },
  {
    name: "Connect",
    title: "Connect it without a popup",
    source: "wagmi config, Playwright",
    ms: 3000,
    lines: [
      code(`devWallet({ impersonateAddress: "${short(ACCOUNT)}" })`),
      code(`await page.click('[data-slot="connect-button"]')`),
      code(`await page.click('[data-slot="wallet-option"]')`),
    ],
  },
  {
    name: "Deposit",
    title: "Send a real transaction",
    source: "Playwright, Anvil log",
    ms: 3000,
    lines: [
      code(`await page.click("text=Deposit 1.5 ETH")`),
      output("eth_sendTransaction"),
      output(`Transaction: ${short(TRANSACTION)}`),
      output("Block Number: 2"),
    ],
  },
  {
    name: "Verify",
    title: "Check the contract and the UI",
    source: "Terminal, Playwright",
    ms: 5600,
    lines: [
      shell(`cropskit dev status --address ${short(VAULT)}`),
      node(2),
      output(`${short(VAULT)}  1.5 ETH`),
      code(`await expect(page.getByText("8.50 ETH")).toBeVisible()`),
    ],
  },
] as const satisfies readonly Step[];

export const RECEIPT = { transaction: short(TRANSACTION), block: 2 };

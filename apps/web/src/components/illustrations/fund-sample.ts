export type Value = string | number | boolean;

/**
 * What the homepage shows of `cropskit dev fund --json`. `tests/integration/cli-dev.test.ts` fails
 * when the CLI has no such key.
 */
export const FUND_SAMPLE = {
  ok: true,
  node: { kind: "anvil", blockNumber: 1482 },
  account: { address: "0xd8dA…", balance: "10" },
} satisfies Record<string, Value | Record<string, Value>>;

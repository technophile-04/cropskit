import { describe, expect, test } from "vite-plus/test";
import { amountProblem, recipientProblem } from "../../apps/playground/src/preview/transfer.ts";

const ATG = "0x34aA3F359A9D614239015126635CE7732c18fDF3";
const BALANCE = 1_500_000_000_000_000_000n;

describe("the amount of a transfer", () => {
  test.each(["0.0001", "1.5", "1", ".5", "1.", " 0.2 ", "0.000000000000000001"])(
    "can be %j",
    (text) => expect(amountProblem(text, BALANCE)).toBeUndefined(),
  );

  test.each([
    ["", "Enter an amount."],
    ["-1", "Enter a positive number, such as 0.0001."],
    ["1e3", "Enter a positive number, such as 0.0001."],
    ["0,1", "Enter a positive number, such as 0.0001."],
    ["0x1", "Enter a positive number, such as 0.0001."],
    [".", "Enter a positive number, such as 0.0001."],
    ["0", "Enter more than 0."],
    ["0.000", "Enter more than 0."],
    // `parseEther` would round it, and so send something other than what the user reads.
    ["0.0000000000000000019", "ETH has at most 18 decimals."],
    ["1.500000000000000001", "That is more than your 1.5 ETH."],
  ])("cannot be %j", (text, problem) => expect(amountProblem(text, BALANCE)).toBe(problem));

  test("is not held against a balance that nobody knows", () => {
    expect(amountProblem("1000000", undefined)).toBeUndefined();
    expect(amountProblem("0.1", 0n)).toBe("That is more than your 0 ETH.");
  });
});

describe("the recipient of a transfer", () => {
  test.each([
    ["", "empty", "Enter an ENS name or an address."],
    ["alice", "typing", "Enter an ENS name or an address."],
    ["0x1234", "typing", "An address is 0x and 40 characters. This has 4."],
    [`0x${"g".repeat(40)}`, "typing", "An address has only the digits 0–9 and a–f after 0x."],
    // One letter of the checksum in the wrong case.
    [ATG.replace("aA", "AA"), "typing", "This address has a typo: its checksum is wrong."],
    ["atg.eth", "looking", "Still looking up this name."],
    ["nobody.eth", "missing", "No address has this name."],
    ["atg.eth", "failed", "The name could not be looked up. Paste the address instead."],
  ] as const)("cannot be %j while it is %s", (text, status, problem) =>
    expect(recipientProblem(text, status)).toBe(problem),
  );

  test("can be anything that leads to an address", () => {
    expect(recipientProblem(ATG, "found")).toBeUndefined();
    expect(recipientProblem("atg.eth", "found")).toBeUndefined();
  });
});

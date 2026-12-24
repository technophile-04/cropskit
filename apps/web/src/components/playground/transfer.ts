import { formatEther, isAddress, parseEther } from "viem";
import type { RecipientStatus } from "./use-recipient";

/** Why `text` cannot be sent to, in words for the user. `undefined` if it can. */
export function recipientProblem(text: string, status: RecipientStatus): string | undefined {
  const typed = text.trim();
  switch (status) {
    case "found":
      return undefined;
    case "looking":
      return "Still looking up this name.";
    case "missing":
      return "No address has this name.";
    case "failed":
      return "The name could not be looked up. Paste the address instead.";
    default:
      if (!/^0x/i.test(typed)) return "Enter an ENS name or an address.";
      if (typed.length !== 42)
        return `An address is 0x and 40 characters. This has ${typed.length - 2}.`;
      return isAddress(typed, { strict: false })
        ? "This address has a typo: its checksum is wrong."
        : "An address has only the digits 0–9 and a–f after 0x.";
  }
}

/** Why `text` ETH cannot be sent, in words for the user. `undefined` if it can. */
export function amountProblem(text: string, balance: bigint | undefined): string | undefined {
  const typed = text.trim();
  if (typed === "") return "Enter an amount.";
  if (!/^(\d+\.?\d*|\.\d+)$/.test(typed)) return "Enter a positive number, such as 0.0001.";
  // `parseEther` would round it.
  if (/\.\d{19}/.test(typed)) return "ETH has at most 18 decimals.";
  const wei = parseEther(typed);
  if (wei === 0n) return "Enter more than 0.";
  if (balance !== undefined && wei > balance)
    return `That is more than your ${shortEther(balance)} ETH.`;
  return undefined;
}

const NUMBER = new Intl.NumberFormat("en-US", { maximumFractionDigits: 5 });

/** An amount to read, not to calculate with: `0.00414`, and never eighteen decimals. */
export function shortEther(wei: bigint): string {
  const amount = Number(formatEther(wei));
  return amount > 0 && amount < 0.00001 ? "<0.00001" : NUMBER.format(amount);
}

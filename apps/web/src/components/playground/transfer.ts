import { formatEther, isAddress, parseEther } from "viem";
import type { RecipientStatus } from "./use-recipient";

/** Why `text` cannot be sent to, in words for the user. `undefined` if it can. */
export function recipientProblem(text: string, status: RecipientStatus): string | undefined {
  const typed = text.trim();
  switch (status) {
    case "found":
      return undefined;
    case "looking":
      return "Resolving ENS name…";
    case "missing":
      return "ENS name not found.";
    case "failed":
      return "ENS lookup failed. Enter an address instead.";
    default:
      if (!/^0x/i.test(typed)) return "Enter an ENS name or 0x address.";
      if (typed.length !== 42)
        return `Expected 40 hex characters after 0x (got ${typed.length - 2}).`;
      return isAddress(typed, { strict: false })
        ? "Invalid EIP-55 checksum."
        : "Address must contain only hex characters (0–9, a–f) after 0x.";
  }
}

/** Why `text` ETH cannot be sent, in words for the user. `undefined` if it can. */
export function amountProblem(text: string, balance: bigint | undefined): string | undefined {
  const typed = text.trim();
  if (typed === "") return "Enter an amount.";
  if (!/^(\d+\.?\d*|\.\d+)$/.test(typed)) return "Enter a positive amount, e.g. 0.0001.";
  // `parseEther` would round it.
  if (/\.\d{19}/.test(typed)) return "Maximum 18 decimal places for ETH.";
  const wei = parseEther(typed);
  if (wei === 0n) return "Amount must be greater than 0.";
  if (balance !== undefined && wei > balance)
    return `Exceeds available balance (${shortEther(balance)} ETH).`;
  return undefined;
}

const NUMBER = new Intl.NumberFormat("en-US", { maximumFractionDigits: 5 });

/** An amount to read, not to calculate with: `0.00414`, and never eighteen decimals. */
export function shortEther(wei: bigint): string {
  const amount = Number(formatEther(wei));
  return amount > 0 && amount < 0.00001 ? "<0.00001" : NUMBER.format(amount);
}

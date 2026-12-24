import type { MockWalletOptions } from "@cropskit/testing";
import { formatEther, type Hex, hexToString, isHex, toHex } from "viem";

/** What a wallet answers when its user says no. */
export const DECLINED = Object.assign(new Error("User rejected the request."), { code: 4001 });

function button(label: string, value: string): HTMLButtonElement {
  const element = document.createElement("button");
  element.textContent = label;
  element.value = value;
  return element;
}

/** Opens the window of a simulated wallet, and waits for the user to answer it. */
async function approve(wallet: string, request: string): Promise<void> {
  const dialog = document.createElement("dialog");
  dialog.className = "wallet-window";
  dialog.setAttribute("aria-label", wallet);
  const title = document.createElement("h2");
  title.textContent = wallet;
  const note = document.createElement("small");
  note.textContent = "Simulated wallet";
  const text = document.createElement("p");
  text.textContent = request;
  const form = document.createElement("form");
  form.method = "dialog";
  form.append(button("Reject", "reject"), button("Confirm", "confirm"));
  dialog.append(title, note, text, form);
  document.body.append(dialog);
  dialog.showModal();
  await new Promise((resolve) => dialog.addEventListener("close", resolve, { once: true }));
  dialog.remove();
  // Escape closes it without an answer, as closing the window of an extension does.
  if (dialog.returnValue !== "confirm") throw DECLINED;
}

const random = (bytes: number): Hex => toHex(crypto.getRandomValues(new Uint8Array(bytes)));

/** How a simulated wallet answers what a form can ask. It signs nothing: the results are random. */
export function answersOf(wallet: string): NonNullable<MockWalletOptions["answers"]> {
  return {
    eth_sendTransaction: async ([{ to, value = "0x0" }]) => {
      await approve(wallet, `Send ${formatEther(BigInt(value))} ETH to ${to}`);
      return random(32);
    },
    personal_sign: async ([message]) => {
      await approve(wallet, isHex(message) ? hexToString(message) : String(message));
      return random(65);
    },
  };
}

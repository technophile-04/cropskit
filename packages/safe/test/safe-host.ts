/**
 * Stands in for the Safe website that has the app in an iframe. The app talks to it through Safe's
 * real SDK, so this answers in the format of `@safe-global/safe-apps-sdk@9`.
 */
import type { SafeInfo } from "@safe-global/safe-apps-sdk";
import { vi } from "vite-plus/test";

type Message = { id: string; method: string; params: unknown };
type Answer = { success: true; data: unknown } | { success: false; error: string };

export const SAFE = {
  safeAddress: "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed",
  chainId: 1,
  threshold: 2,
  owners: ["0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359"],
  isReadOnly: false,
} as const satisfies Readonly<Omit<SafeInfo, "owners">> & { owners: readonly string[] };
export const SAFE_TX_HASH = `0x${"ab".repeat(32)}`;

export type Host = {
  /** What the app asked for, by method name. */
  asked: string[];
  origin: string;
  answer: (message: Message) => Answer | undefined | Promise<Answer | undefined>;
};

export function approve({ method }: Message): Answer {
  if (method === "getSafeInfo") return { success: true, data: SAFE };
  if (method === "sendTransactions") return { success: true, data: { safeTxHash: SAFE_TX_HASH } };
  return { success: false, error: `Unexpected ${method}` };
}

/** Puts the page in an iframe on the host's website, until `vi.unstubAllGlobals()`. */
export function embed(answer: Host["answer"] = approve): Host {
  const host: Host = { asked: [], origin: "https://app.safe.global", answer };
  const parent = {
    async postMessage(message: Message) {
      host.asked.push(message.method);
      const reply = await host.answer(message);
      if (!reply) return;
      const data = { id: message.id, version: "9.1.0", ...reply };
      window.dispatchEvent(
        Object.assign(new Event("message"), { data, source: parent, origin: host.origin }),
      );
    },
  };
  vi.stubGlobal("parent", parent);
  return host;
}

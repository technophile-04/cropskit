import { normalizeError } from "@cropskit/core";
import type { ReactNode } from "react";
import { BaseError } from "viem";
import { mainnet } from "wagmi/chains";
import type { RequestState } from "./use-wallet-request.ts";

type Props = { state: RequestState; isSimulated: boolean; onStopWaiting: () => void };

/** What is going on between the form and the wallet, in one line below the buttons. */
export function RequestStatus({ state, isSimulated, onStopWaiting }: Props): ReactNode {
  return (
    <p role="status" data-tone={TONES[state.status]}>
      {describe(state, isSimulated)}
      {state.status === "waiting" && (
        <button type="button" className="chip" onClick={onStopWaiting}>
          Stop waiting
        </button>
      )}
      {"hash" in state && !isSimulated && (
        <a
          href={`${mainnet.blockExplorers.default.url}/tx/${state.hash}`}
          target="_blank"
          rel="noreferrer"
        >
          View transaction
        </a>
      )}
    </p>
  );
}

const TONES: Partial<Record<RequestState["status"], "good" | "bad">> = {
  failed: "bad",
  unconfirmed: "bad",
  signed: "good",
  confirmed: "good",
};

function describe(state: RequestState, isSimulated: boolean): ReactNode {
  switch (state.status) {
    case "idle":
      return isSimulated
        ? "Simulation only. Nothing will be sent."
        : "Real wallets, real ETH. Yours asks you before anything happens.";
    case "waiting":
      return "Check your wallet to approve or decline.";
    case "signed":
      return (
        <>
          Signed. <code>{`${state.signature.slice(0, 10)}…${state.signature.slice(-8)}`}</code>
        </>
      );
    case "sent":
      return "Sent. Waiting for the network to confirm it.";
    case "confirmed":
      return isSimulated
        ? "Confirmed. This was a simulation, so no ETH moved."
        : `Confirmed in block ${state.receipt.blockNumber}.`;
    case "unconfirmed":
      return `Sent, but not confirmed. ${reasonOf(state.error)}`;
    default: {
      const { code, message } = normalizeError(state.error);
      const outcome = state.kind === "send" ? "sent" : "signed";
      return (
        <>
          {code === "E_USER_REJECTED" && `You declined, so nothing was ${outcome}.`}
          {code === "E_INTERNAL" && reasonOf(state.error)}
          {code !== "E_USER_REJECTED" && code !== "E_INTERNAL" && message} <code>{code}</code>
        </>
      );
    }
  }
}

/** The one line in which `viem` says what went wrong, without the request that follows it. */
const reasonOf = (error: Error): string =>
  error instanceof BaseError ? error.shortMessage : error.message;

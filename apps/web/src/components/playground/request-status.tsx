import { normalizeError } from "@cropskit/core";
import { useWallet } from "@cropskit/react";
import type { ReactNode } from "react";
import { BaseError } from "viem";
import { mainnet } from "wagmi/chains";
import { useApproval } from "./approvals";
import type { RequestState } from "./use-wallet-request";

type Props = { state: RequestState; isDemo: boolean; onStopWaiting: () => void };

const TONES: Partial<Record<RequestState["status"], "good" | "bad">> = {
  failed: "bad",
  unconfirmed: "bad",
  signed: "good",
  confirmed: "good",
};

/** What is going on between the form and the wallet, below the buttons. */
export function RequestStatus({ state, isDemo, onStopWaiting }: Props): ReactNode {
  const { status } = useWallet();
  const approval = useApproval();
  const isWaiting = state.status === "waiting";
  if (isDemo && isWaiting && approval)
    return (
      <div className="pg-approval" role="group" aria-label={approval.wallet}>
        <p role="status">
          <strong>{approval.wallet}</strong> {approval.request}
        </p>
        <div className="pg-buttons">
          <button type="button" onClick={() => approval.answer(false)}>
            Reject
          </button>
          <button type="button" className="pg-primary" onClick={() => approval.answer(true)}>
            Approve
          </button>
        </div>
      </div>
    );
  return (
    <p className="pg-status" role="status" data-tone={TONES[state.status]}>
      {state.status === "idle" && status === "disconnected"
        ? "Connect a wallet to send or sign."
        : describe(state, isDemo)}
      {isWaiting && !isDemo && (
        <button type="button" onClick={onStopWaiting}>
          Stop waiting
        </button>
      )}
      {"hash" in state && !isDemo && (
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

function describe(state: RequestState, isDemo: boolean): ReactNode {
  switch (state.status) {
    case "idle":
      return isDemo
        ? "Simulated wallet. No ETH leaves an account."
        : "Requests require approval in your wallet.";
    case "waiting":
      return "Confirm or reject in your wallet.";
    case "signed":
      return (
        <>
          Signed. <code>{`${state.signature.slice(0, 10)}…${state.signature.slice(-8)}`}</code>
        </>
      );
    case "sent":
      return "Broadcast. Waiting for confirmation.";
    case "confirmed":
      return isDemo
        ? "Confirmed in simulation. No ETH moved."
        : `Confirmed in block ${state.receipt.blockNumber}.`;
    case "unconfirmed":
      return `Broadcast, but not confirmed. ${reasonOf(state.error)}`;
    default: {
      const { code, message } = normalizeError(state.error);
      if (code === "E_USER_REJECTED")
        return `Request rejected. Nothing was ${state.kind === "send" ? "sent" : "signed"}.`;
      return code === "E_INTERNAL" ? reasonOf(state.error) : message;
    }
  }
}

/** The one line in which `viem` says what went wrong, without the request that follows it. */
const reasonOf = (error: Error): string =>
  error instanceof BaseError ? error.shortMessage : error.message;

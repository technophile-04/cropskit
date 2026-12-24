import type { WalletState } from "@cropskit/core";
import { useWallet } from "@cropskit/react";
import { NetworkSwitcher } from "@cropskit/ui";
import { type ReactNode, type SubmitEvent, useId, useState } from "react";
import { parseEther } from "viem";
import { useBalance } from "wagmi";
import { mainnet } from "wagmi/chains";
import { AddressInput } from "./address-input";
import { RequestStatus } from "./request-status";
import { amountProblem, recipientProblem, shortEther } from "./transfer";
import { useRecipient } from "./use-recipient";
import { useWalletRequest } from "./use-wallet-request";

const MESSAGE = "Hello from the cropskit playground! Signing this is free and moves nothing.";

type Props = {
  isDemo: boolean;
  /** Who the form starts with. */
  recipient: string;
};

/** The app around the kit: a form that sends, signs, and keeps its draft whatever the wallet does. */
export function SendCard({ isDemo, recipient: firstRecipient }: Props): ReactNode {
  const wallet = useWallet();
  const address = "address" in wallet ? wallet.address : undefined;
  const { data: balance } = useBalance({
    address,
    chainId: mainnet.id,
    query: { enabled: address !== undefined },
  });

  const [draft, setDraft] = useState({ recipient: firstRecipient, amount: "0.0001" });
  /** From the first try to send on, the form says what is wrong with it while the user types. */
  const [isChecked, setIsChecked] = useState(false);
  const recipient = useRecipient(draft.recipient);
  const problems = {
    recipient: recipientProblem(draft.recipient, recipient.status),
    amount: amountProblem(draft.amount, address && balance?.value),
  };
  // An answer from ENS is news at any time.
  const isAnswered = recipient.status === "missing" || recipient.status === "failed";

  const { state, send, sign, forget } = useWalletRequest(address);
  const isWaiting = state.status === "waiting";
  const edit = (change: Partial<typeof draft>): void => {
    setDraft((current) => ({ ...current, ...change }));
    // What was said about the last draft does not hold for this one. An open request still does.
    if (!isWaiting) forget();
  };
  const onSubmit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (isWaiting) return;
    forget();
    setIsChecked(true);
    const wrong = problems.recipient ? "recipient" : problems.amount && "amount";
    if (wrong) event.currentTarget.querySelector<HTMLInputElement>(`[name=${wrong}]`)?.focus();
    else if (recipient.status === "found") {
      setIsChecked(false);
      send(recipient.address, parseEther(draft.amount.trim()));
    }
  };
  return (
    <form className="pg-card" aria-label="Send ETH" onSubmit={onSubmit}>
      <h3>Send ETH</h3>
      <NetworkSwitcher chainId={mainnet.id} />
      <AddressInput
        value={draft.recipient}
        onChange={(next) => edit({ recipient: next })}
        recipient={recipient}
        problem={isChecked || isAnswered ? problems.recipient : undefined}
      />
      <AmountField
        value={draft.amount}
        onChange={(next) => edit({ amount: next })}
        balance={address && balance?.value}
        problem={isChecked ? problems.amount : undefined}
      />
      <Buttons wallet={wallet} isWaiting={isWaiting} onSign={() => sign(MESSAGE)} />
      <RequestStatus state={state} isDemo={isDemo} onStopWaiting={forget} />
    </form>
  );
}

type AmountProps = {
  value: string;
  onChange: (value: string) => void;
  /** What there is to spend, if anyone knows. */
  balance: bigint | undefined;
  problem: string | undefined;
};

function AmountField({ value, onChange, balance, problem }: AmountProps): ReactNode {
  const id = useId();
  return (
    <div className="pg-field">
      <div className="pg-label">
        <label htmlFor={id}>Amount</label>
        {balance !== undefined && <span>Balance {shortEther(balance)} ETH</span>}
      </div>
      <div className="pg-input" data-invalid={problem !== undefined}>
        <input
          id={id}
          name="amount"
          autoComplete="off"
          inputMode="decimal"
          placeholder="0"
          aria-describedby={`${id}-problem`}
          aria-invalid={problem !== undefined}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <span className="pg-unit">ETH</span>
      </div>
      <p id={`${id}-problem`} role="status" data-problem={problem !== undefined}>
        {problem}
      </p>
    </div>
  );
}

type ButtonsProps = {
  wallet: WalletState;
  /** While the wallet has a request open, these keep the focus but do nothing. */
  isWaiting: boolean;
  onSign: () => void;
};

function Buttons({ wallet, isWaiting, onSign }: ButtonsProps): ReactNode {
  const isConnected = wallet.status === "connected";
  const isReady = isConnected && wallet.chain.id === mainnet.id;
  return (
    <div className="pg-buttons">
      <button type="submit" className="pg-primary" disabled={!isReady} aria-disabled={isWaiting}>
        Send
      </button>
      <button
        type="button"
        disabled={!isConnected}
        aria-disabled={isWaiting}
        onClick={isWaiting ? undefined : onSign}
      >
        Sign message
      </button>
    </div>
  );
}

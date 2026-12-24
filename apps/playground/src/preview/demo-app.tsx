import type { WalletState } from "@cropskit/core";
import { useWallet } from "@cropskit/react";
import { ConnectButton, NetworkSwitcher } from "@cropskit/ui";
import { base, metaMask, rabby, rainbow } from "@cropskit/walletconnect/catalog";
import { type ReactNode, type SubmitEvent, useState } from "react";
import { parseEther } from "viem";
import { useBalance } from "wagmi";
import { mainnet } from "wagmi/chains";
import { AmountField } from "./amount-field.tsx";
import { RecipientField } from "./recipient-field.tsx";
import { RequestStatus } from "./request-status.tsx";
import { amountProblem, recipientProblem } from "./transfer.ts";
import { useRecipient } from "./use-recipient.ts";
import { useWalletRequest } from "./use-wallet-request.ts";

const PHONE_WALLETS = [metaMask, rainbow, rabby, base];
/** Little enough to approve by accident. */
const TINY_AMOUNT = "0.0001";
const MESSAGE = "Hello from the cropskit playground! Signing this is free and moves nothing.";

type Props = {
  /** What the account is called, in a simulation that knows. Never for a wallet of the user's own. */
  ensName: string | undefined;
  /** Whether the app may ask the chain things before its user does anything. */
  isSimulated: boolean;
};

/** The app that the kit has to get along with: a form whose draft must survive everything. */
export function DemoApp({ ensName, isSimulated }: Props): ReactNode {
  const wallet = useWallet();
  const address = "address" in wallet ? wallet.address : undefined;

  const [hasStarted, setHasStarted] = useState(false);
  const asks = isSimulated || hasStarted;
  const { data: balance } = useBalance({
    address,
    chainId: mainnet.id,
    query: { enabled: asks && address !== undefined },
  });

  const [draft, setDraft] = useState({ recipient: "", amount: TINY_AMOUNT });
  /** From the first try to send on, the form says all that is wrong with it while the user types. */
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
    <div className="app">
      <header>
        <strong>Demo app</strong>
        <ConnectButton
          mobileWallets={PHONE_WALLETS}
          ensName={ensName}
          resolveEns={isSimulated || address !== undefined}
          showBalance
        />
      </header>
      <main>
        <NetworkSwitcher chainId={mainnet.id} />
        <form onFocus={() => setHasStarted(true)} onSubmit={onSubmit}>
          <h1>Send ETH</h1>
          <RecipientField
            value={draft.recipient}
            onChange={(next) => edit({ recipient: next })}
            recipient={recipient}
            problem={isChecked || isAnswered ? problems.recipient : undefined}
            me={address && (ensName ?? address)}
          />
          <AmountField
            value={draft.amount}
            onChange={(next) => edit({ amount: next })}
            balance={address && balance?.value}
            problem={isChecked ? problems.amount : undefined}
          />
          <Buttons
            wallet={wallet}
            amount={problems.amount ? undefined : draft.amount.trim()}
            isWaiting={isWaiting}
            onSign={() => sign(MESSAGE)}
          />
          <RequestStatus state={state} isSimulated={isSimulated} onStopWaiting={forget} />
        </form>
      </main>
    </div>
  );
}

type ButtonsProps = {
  wallet: WalletState;
  /** How much the form would send, if that makes sense. */
  amount: string | undefined;
  /** While the wallet has a request open, these keep the focus but do nothing. */
  isWaiting: boolean;
  onSign: () => void;
};

function Buttons({ wallet, amount, isWaiting, onSign }: ButtonsProps): ReactNode {
  const isConnected = wallet.status === "connected";
  const isReady = isConnected && wallet.chain.id === mainnet.id;
  const missing = "address" in wallet ? "Switch network to send" : "Connect a wallet to send";
  return (
    <div className="buttons">
      <button type="submit" disabled={!isReady} aria-disabled={isWaiting}>
        {isReady ? ["Send", amount, "ETH"].filter(Boolean).join(" ") : missing}
      </button>
      <button
        type="button"
        className="secondary"
        disabled={!isConnected}
        aria-disabled={isWaiting}
        onClick={isWaiting ? undefined : onSign}
      >
        Sign message
      </button>
    </div>
  );
}

import { useWallet } from "@cropskit/react";
import { ConnectButton, NetworkSwitcher } from "@cropskit/ui";
import { base, metaMask, rabby, rainbow } from "@cropskit/walletconnect/catalog";
import { type ReactNode, useState } from "react";
import { mainnet } from "wagmi/chains";
import { AmountField } from "./amount-field.tsx";
import { RecipientField } from "./recipient-field.tsx";

const PHONE_WALLETS = [metaMask, rainbow, rabby, base];

type Props = {
  /** The user's name, if the app has looked it up already. */
  ensName: string | undefined;
  /** Whether the app may ask the chain things before its user does anything. */
  isSimulated: boolean;
};

/** The app that the kit has to get along with: a form whose draft must survive everything. */
export function DemoApp({ ensName, isSimulated }: Props): ReactNode {
  const wallet = useWallet();
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("0.025");
  const [hasStarted, setHasStarted] = useState(false);
  const asks = isSimulated || hasStarted;
  const [isReviewed, setIsReviewed] = useState(false);
  const isReady = wallet.status === "connected" && wallet.chain.id === mainnet.id;
  const address = "address" in wallet ? wallet.address : undefined;
  const me = address && (ensName ?? address);
  return (
    <div className="app">
      <header>
        <strong>Demo app</strong>
        <ConnectButton
          mobileWallets={PHONE_WALLETS}
          ensName={ensName}
          resolveEns={asks}
          showBalance
          accountActions={
            me !== undefined && (
              <button type="button" onClick={() => setRecipient(me)}>
                <svg data-icon="fill" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 8a7 7 0 0 1 14 0" />
                </svg>
                Fill recipient
              </button>
            )
          }
        />
      </header>
      <main>
        <NetworkSwitcher chainId={mainnet.id} />
        <form
          onFocus={() => setHasStarted(true)}
          onSubmit={(event) => {
            event.preventDefault();
            setIsReviewed(true);
          }}
        >
          <h1>Send ETH</h1>
          <RecipientField value={recipient} onChange={setRecipient} me={me} />
          <AmountField value={amount} onChange={setAmount} owner={asks ? address : undefined} />
          <button type="submit" disabled={!isReady}>
            {address && !isReady ? "Switch network to review" : "Review transfer"}
          </button>
          <p role="status">
            {isReviewed ? "Reviewed. Nothing was sent." : "Simulation only. Nothing will be sent."}
          </p>
        </form>
      </main>
    </div>
  );
}

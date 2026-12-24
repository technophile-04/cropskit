import { useWallet } from "@cropskit/react";
import { ConnectButton, NetworkSwitcher } from "@cropskit/ui";
import { base, metaMask, rabby, rainbow } from "@cropskit/walletconnect/catalog";
import { type ReactNode, useState } from "react";
import { mainnet } from "wagmi/chains";

const PHONE_WALLETS = [metaMask, rainbow, rabby, base];

/** The app that the kit has to get along with: a form whose draft must survive everything. */
export function DemoApp({ isKnownUser }: { isKnownUser: boolean }): ReactNode {
  const wallet = useWallet();
  const [recipient, setRecipient] = useState("");
  const [isReviewed, setIsReviewed] = useState(false);
  const isReady = wallet.status === "connected" && wallet.chain.id === mainnet.id;
  return (
    <div className="app">
      <header>
        <strong>Demo app</strong>
        <ConnectButton
          mobileWallets={PHONE_WALLETS}
          ensName={isKnownUser ? "mira.eth" : undefined}
          showBalance
          accountActions={
            "address" in wallet && (
              <button type="button" onClick={() => setRecipient(wallet.address)}>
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
          onSubmit={(event) => {
            event.preventDefault();
            setIsReviewed(true);
          }}
        >
          <h1>Send ETH</h1>
          <label>
            Recipient
            <input
              name="recipient"
              autoComplete="off"
              spellCheck={false}
              placeholder="Name or address"
              value={recipient}
              onChange={(event) => setRecipient(event.target.value)}
            />
          </label>
          <label>
            Amount in ETH
            <input name="amount" autoComplete="off" inputMode="decimal" defaultValue="0.025" />
          </label>
          <button type="submit" disabled={!isReady}>
            {"address" in wallet && !isReady ? "Switch network to review" : "Review transfer"}
          </button>
          <p role="status">
            {isReviewed ? "Reviewed. Nothing was sent." : "Simulation only. Nothing will be sent."}
          </p>
        </form>
      </main>
    </div>
  );
}

import type { WalletState } from "@cropskit/core";
import { type MobileWallet, useConnectDialog, useWallet } from "@cropskit/react";
import { type ReactNode, useRef } from "react";
import { type AccountOptions, AccountSurface } from "./account-popover.tsx";
import { ChainBadge } from "./chain-logo.tsx";
import { ConnectDialog } from "./connect-modal.tsx";
import { Icon } from "./icon.tsx";
import { Avatar, type Identity, shorten, useIdentity } from "./identity.tsx";

export type ConnectButtonProps = AccountOptions & {
  /**
   * Wallet apps to open from a phone, such as entries of `@cropskit/walletconnect/catalog`. They need
   * a connector that pairs.
   */
  mobileWallets?: readonly MobileWallet[] | undefined;
};

/** Connects a wallet, then shows the account. The one component most apps need. */
export function ConnectButton({ mobileWallets, ...options }: ConnectButtonProps): ReactNode {
  const wallet = useWallet();
  const dialog = useConnectDialog({ mobileWallets });
  const identity = useIdentity("address" in wallet ? wallet.address : undefined, options);
  const buttonRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <AccountSurface
        wallet={wallet}
        identity={identity}
        options={options}
        onConnect={() => dialog.setOpen(true)}
        trigger={
          <button
            ref={buttonRef}
            type="button"
            disabled={wallet.status === "loading"}
            aria-busy={wallet.status === "loading"}
            data-cropskit=""
            data-slot="connect-button"
            data-state={wallet.status}
            data-network-status={NETWORK_STATUS[wallet.status]}
          >
            {/* A new element for each state, which then fades in. */}
            <span key={wallet.status} data-slot="label">
              <Label wallet={wallet} identity={identity} />
            </span>
          </button>
        }
      />
      <ConnectDialog
        dialog={dialog}
        finalFocus={buttonRef}
        portalContainer={options.portalContainer}
      />
    </>
  );
}

const NETWORK_STATUS: Partial<Record<WalletState["status"], string>> = {
  connected: "supported",
  "unsupported-chain": "unsupported",
};

function Label({ wallet, identity }: { wallet: WalletState; identity: Identity }): ReactNode {
  if (wallet.status === "loading")
    return (
      <>
        <span data-slot="skeleton" />
        <span data-visually-hidden="">Restoring wallet</span>
      </>
    );
  if (wallet.status === "disconnected")
    return (
      <>
        <Icon name="wallet" />
        Connect wallet
      </>
    );
  const { address } = wallet;
  return (
    <>
      <Avatar address={address} src={identity.avatar} />
      {identity.name === undefined ? (
        <span data-slot="fingerprint">{shorten(address)}</span>
      ) : (
        <span data-slot="ens">{identity.name}</span>
      )}
      <ChainBadge chain={wallet.status === "connected" ? wallet.chain : undefined} />
    </>
  );
}

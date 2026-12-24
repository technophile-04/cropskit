import type { Address, Hex, TransactionReceipt } from "viem";
import { useSendTransaction, useSignMessage, useWaitForTransactionReceipt } from "wagmi";
import { mainnet } from "wagmi/chains";

type Kind = "send" | "sign";

/** What became of the last thing that the form asked the wallet for. */
export type RequestState =
  | { status: "idle" }
  | { status: "waiting" }
  | { status: "failed"; kind: Kind; error: Error }
  | { status: "signed"; signature: Hex }
  | { status: "sent"; hash: Hex }
  | { status: "unconfirmed"; hash: Hex; error: Error }
  | { status: "confirmed"; hash: Hex; receipt: TransactionReceipt };

type WalletRequest = {
  state: RequestState;
  send: (to: Address, value: bigint) => void;
  sign: (message: string) => void;
  /** Forgets the last request. A wallet that still answers it is not listened to. */
  forget: () => void;
};

/** Asks the wallet of `account` for one thing at a time, and follows a transfer into a block. */
export function useWalletRequest(account: Address | undefined): WalletRequest {
  const sending = useSendTransaction();
  const signing = useSignMessage();
  const receipt = useWaitForTransactionReceipt({
    hash: sending.data,
    chainId: mainnet.id,
    // It already waits for minutes, and a transfer that failed on chain stays failed.
    query: { retry: false },
  });

  const forget = (): void => {
    sending.reset();
    signing.reset();
  };
  const read = (): RequestState => {
    // An answer to one account says nothing to the next.
    if (sending.variables && sending.variables.account === account) {
      if (sending.isPending) return { status: "waiting" };
      if (sending.error) return { status: "failed", kind: "send", error: sending.error };
      const hash = sending.data;
      if (hash === undefined) return { status: "idle" };
      if (receipt.data) return { status: "confirmed", hash, receipt: receipt.data };
      if (receipt.error) return { status: "unconfirmed", hash, error: receipt.error };
      return { status: "sent", hash };
    }
    if (signing.variables && signing.variables.account === account) {
      if (signing.isPending) return { status: "waiting" };
      if (signing.error) return { status: "failed", kind: "sign", error: signing.error };
      if (signing.data !== undefined) return { status: "signed", signature: signing.data };
    }
    return { status: "idle" };
  };
  return {
    state: read(),
    send: (to, value) => {
      forget();
      if (account) sending.mutate({ account, to, value, chainId: mainnet.id });
    },
    sign: (message) => {
      forget();
      if (account) signing.mutate({ account, message });
    },
    forget,
  };
}

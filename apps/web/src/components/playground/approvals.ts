import { useSyncExternalStore } from "react";

/** What a wallet answers when its user says no. */
const DECLINED = Object.assign(new Error("User rejected the request."), { code: 4001 });

/** A sandbox wallet that waits for its user. */
export type Approval = {
  wallet: string;
  request: string;
  answer: (isApproved: boolean) => void;
};

let open: Approval | undefined;
const listeners = new Set<() => void>();

function show(next: Approval | undefined): void {
  open = next;
  for (const listener of listeners) listener();
}

/** Asks the visitor in the page, where a real wallet would open its own window. */
export function askUser(wallet: string, request: string): Promise<void> {
  // Like an extension, it has room for one request.
  open?.answer(false);
  return new Promise((resolve, reject) => {
    const answer = (isApproved: boolean): void => {
      show(undefined);
      if (isApproved) resolve();
      else reject(DECLINED);
    };
    show({ wallet, request, answer });
  });
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useApproval = (): Approval | undefined =>
  useSyncExternalStore(
    subscribe,
    () => open,
    () => undefined,
  );

import { createContext, use } from "react";

/** The signed-in account, as screens need it. */
export interface Account {
  /** Changes on this device the server does not have yet (after trying to send them). */
  pendingChanges(): Promise<number>;
  /** Erases this account's collection from the device, then signs out (decision mtg-i1y.67). */
  signOut(): Promise<void>;
}

export const AccountContext = createContext<Account | null>(null);

export function useAccount(): Account {
  const account = use(AccountContext);
  if (!account) throw new Error("useAccount() must be used inside an account");
  return account;
}

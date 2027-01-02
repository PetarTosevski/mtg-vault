import { createContext, use } from "react";

/** The signed-in account, as screens need it. */
export interface Account {
  /** The name shown beside what the account makes public (decision mtg-i1y.120); null in a test without one. */
  username: string | null;
  /** Changes the username. Throws VaultError USERNAME_INVALID or USERNAME_TAKEN. */
  setUsername(username: string): Promise<void>;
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

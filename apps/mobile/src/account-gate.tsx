import { useAuthActions, useConvexAuth } from "@convex-dev/auth/react";
import { api } from "@mtg/backend/api";
import { useQuery, type ConvexReactClient } from "convex/react";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { AccountContext, type Account } from "./account-context.tsx";
import { useSignInActions } from "./auth/sign-in-actions.ts";
// No extension: Metro picks composition.web.ts for the web build.
import { createAppServices } from "./composition";
import { SignInScreen } from "./screens/SignInScreen.tsx";
import { VaultProvider } from "./vault-context.tsx";

/**
 * Accounts are required (decision mtg-i1y.66): signed out shows the sign-in
 * screen; signed in opens that account's own vault on this device.
 */
export function AccountGate(props: {
  convex: ConvexReactClient;
  loading: ReactNode;
  failed: ReactNode;
  children: ReactNode;
}) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  if (isLoading || (isAuthenticated && me === undefined)) return props.loading;
  if (!isAuthenticated || !me) return <SignedOut />;
  return <AccountVault key={me.id} accountId={me.id} {...props} />;
}

function SignedOut() {
  return <SignInScreen actions={useSignInActions()} />;
}

function AccountVault(props: {
  accountId: string;
  convex: ConvexReactClient;
  loading: ReactNode;
  failed: ReactNode;
  children: ReactNode;
}) {
  // Created once per account (the key above remounts on a different account).
  const [services] = useState(() => createAppServices(props.accountId, props.convex));
  useEffect(
    () => () => {
      void services.then((s) => s.close()).catch(() => undefined);
    },
    [services],
  );
  const { signOut } = useAuthActions();
  const account = useMemo<Account>(
    () => ({
      pendingChanges: async () => (await services).device.pendingChanges(),
      async signOut() {
        try {
          await (await services).device.erase();
        } catch (error) {
          // Signing out still goes ahead: the copy is kept per account, so no one else sees it.
          console.warn("Could not erase this device's copy of the collection.", error);
        }
        await signOut();
      },
    }),
    [services, signOut],
  );
  return (
    <AccountContext value={account}>
      <VaultProvider services={services} loading={props.loading} failed={props.failed}>
        {props.children}
      </VaultProvider>
    </AccountContext>
  );
}

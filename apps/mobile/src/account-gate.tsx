import { useAuthActions, useConvexAuth } from "@convex-dev/auth/react";
import { api } from "@mtg/backend/api";
import { useQuery, type ConvexReactClient } from "convex/react";
import { usePathname, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { AccountContext, type Account } from "./account-context.tsx";
import { useSignInActions } from "./auth/sign-in-actions.ts";
// No extension: Metro picks composition.web.ts for the web build.
import { createAppServices } from "./composition";
import { GuestDeck, sharedDeckId } from "./screens/shared/GuestDeck.tsx";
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
  if (!isAuthenticated || !me) return <SignedOut convex={props.convex} />;
  return <AccountVault key={me.id} accountId={me.id} {...props} />;
}

/** The sign-in screen; a public deck's link shows that deck instead (decision mtg-i1y.119). */
function SignedOut({ convex }: { convex: ConvexReactClient }) {
  const actions = useSignInActions();
  const router = useRouter();
  const shared = sharedDeckId(usePathname());
  if (shared !== null)
    return <GuestDeck deckId={shared} convex={convex} onEnter={() => router.replace("/")} />;
  return <SignInScreen actions={actions} />;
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

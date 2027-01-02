import { useAuthActions, useConvexAuth } from "@convex-dev/auth/react";
import { api } from "@mtg/backend/api";
import { VaultError } from "@mtg/core";
import { useMutation, useQuery, type ConvexReactClient } from "convex/react";
import { ConvexError } from "convex/values";
import { usePathname, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { ReactNode } from "react";
import { AccountContext, type Account } from "./account-context.tsx";
import { useSignInActions } from "./auth/sign-in-actions.ts";
// No extension: Metro picks composition.web.ts for the web build.
import { createAppServices } from "./composition";
import { GuestShared, sharedLink } from "./screens/shared/GuestShared.tsx";
import { SignInScreen } from "./screens/SignInScreen.tsx";
import { UsernameForm } from "./screens/UsernameForm.tsx";
import { colors, fonts } from "./theme.ts";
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
  // Every account has a username before it has a vault (decision mtg-i1y.120).
  if (me.username === null) return <FirstUsername />;
  return <AccountVault key={me.id} accountId={me.id} username={me.username} {...props} />;
}

/** The sign-in screen; a public deck's or binder's link shows that instead (decisions mtg-i1y.119, .122). */
function SignedOut({ convex }: { convex: ConvexReactClient }) {
  const actions = useSignInActions();
  const router = useRouter();
  const shared = sharedLink(usePathname());
  if (shared !== null)
    return <GuestShared link={shared} convex={convex} onEnter={() => router.replace("/")} />;
  return <SignInScreen actions={actions} />;
}

/** The backend's refusal of a username as the app's error (rule 5); anything else passes through. */
function useSetUsername(): (username: string) => Promise<void> {
  const send = useMutation(api.users.setUsername);
  return useCallback(
    async (username: string) => {
      try {
        await send({ username });
      } catch (error) {
        const code =
          error instanceof ConvexError ? (error.data as { code?: unknown } | null)?.code : null;
        if (code === "USERNAME_INVALID" || code === "USERNAME_TAKEN") throw new VaultError(code);
        throw error;
      }
    },
    [send],
  );
}

/** Asked once, right after the first sign-in: the account's query then answers with the name and the vault opens. */
function FirstUsername() {
  const save = useSetUsername();
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.panel}>
        <Text role="heading" aria-level={1} style={styles.title}>
          Choose a username
        </Text>
        <UsernameForm current={null} onSave={save} />
      </View>
    </SafeAreaView>
  );
}

function AccountVault(props: {
  accountId: string;
  username: string;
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
  const setUsername = useSetUsername();
  const { username } = props;
  const account = useMemo<Account>(
    () => ({
      username,
      setUsername,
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
    [services, signOut, username, setUsername],
  );
  return (
    <AccountContext value={account}>
      <VaultProvider services={services} loading={props.loading} failed={props.failed}>
        {props.children}
      </VaultProvider>
    </AccountContext>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.ground, justifyContent: "center", padding: 24 },
  panel: { width: "100%", maxWidth: 420, alignSelf: "center", gap: 12 },
  title: { fontFamily: fonts.display, fontSize: 28, color: colors.text },
});

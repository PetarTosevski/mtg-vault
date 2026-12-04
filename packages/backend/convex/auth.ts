import { ConvexCredentials } from "@convex-dev/auth/providers/ConvexCredentials";
import { convexAuth, createAccount, retrieveAccount } from "@convex-dev/auth/server";
import { env } from "./_generated/server";
import { codeProvider } from "./lib/codeEmail";
import { normalizeEmail } from "@mtg/protocol";
import { testSecretMatches } from "./lib/testMode";

export const TEST_PROVIDER_ID = "test";

/**
 * Test-only sign-in by email + secret, for automated tests. Refused (null)
 * everywhere except a local backend with `TEST_SIGN_IN_SECRET` set and matched.
 */
const testSignIn = ConvexCredentials({
  id: TEST_PROVIDER_ID,
  authorize: async (credentials, ctx) => {
    if (!testSecretMatches(env, credentials.secret)) return null;
    const id = typeof credentials.email === "string" ? normalizeEmail(credentials.email) : null;
    if (id === null) return null;
    const existing = await retrieveAccount(ctx, {
      provider: TEST_PROVIDER_ID,
      account: { id },
    }).catch(() => null);
    if (existing) return { userId: existing.user._id };
    const { user } = await createAccount(ctx, {
      provider: TEST_PROVIDER_ID,
      account: { id },
      profile: { email: id, emailVerificationTime: Date.now() },
    });
    return { userId: user._id };
  },
});

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [codeProvider, testSignIn],
});

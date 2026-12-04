export type Env = Readonly<Record<string, string | undefined>>;

/** True only on a backend running on this machine, never on a convex.cloud deployment. */
export function isLocalBackend(env: Env): boolean {
  const url = env.CONVEX_CLOUD_URL;
  if (!url || url.includes(".convex.cloud")) return false;
  try {
    const { hostname } = new URL(url);
    return hostname === "localhost" || hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

/** Compares two strings in time independent of where they first differ. */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Test mode: a local backend with `TEST_SIGN_IN_SECRET` set. Then sign-in codes
 * are stored for the tests instead of emailed, and the test sign-in works with
 * the secret. Anywhere else both are refused.
 */
export function testMode(env: Env): boolean {
  return isLocalBackend(env) && !!env.TEST_SIGN_IN_SECRET;
}

/** The secret check for test-only routes and sign-in. */
export function testSecretMatches(env: Env, secret: unknown): boolean {
  const expected = env.TEST_SIGN_IN_SECRET;
  return (
    testMode(env) && typeof secret === "string" && !!expected && constantTimeEqual(secret, expected)
  );
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

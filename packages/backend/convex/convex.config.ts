import rateLimiter from "@convex-dev/rate-limiter/convex.config";
import { defineApp } from "convex/server";
import { v } from "convex/values";

/**
 * Environment variables, read through the typed `env` from `_generated/server`.
 * Set them with `pnpm backend:env set NAME value` (local) or `npx convex env set`
 * (cloud), never in the app's .env files.
 *
 * - `AUTH_RESEND_KEY`, `MAIL_FROM`: send sign-in codes through Resend.
 * - `TEST_SIGN_IN_SECRET`: enables the test sign-in and the stored test codes,
 *   honoured only on a local backend (`lib/testMode.ts`).
 * - `SITE_URL`, `JWT_PRIVATE_KEY`, `JWKS`: Convex Auth.
 */
const app = defineApp({
  env: {
    AUTH_RESEND_KEY: v.optional(v.string()),
    MAIL_FROM: v.optional(v.string()),
    TEST_SIGN_IN_SECRET: v.optional(v.string()),
  },
});

app.use(rateLimiter);

export default app;

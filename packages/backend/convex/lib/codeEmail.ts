/**
 * Sign-in by emailed one-time code (decision mtg-i1y.65). Codes go out through
 * Resend's HTTP API with plain `fetch` (no dependency); `AUTH_RESEND_KEY` and
 * `MAIL_FROM` live only in the Convex environment and are never logged.
 * In test mode (local backend + secret) nothing is sent: the code is stored in
 * `testCodes` for the tests (`convex/testCodes.ts`).
 * Pattern from the Duality Heart project (convex/lib/authEmail.ts).
 */
import { z } from "zod";
import { Email } from "@convex-dev/auth/providers/Email";
import { HOUR, RateLimiter } from "@convex-dev/rate-limiter";
import { components, internal } from "../_generated/api";
import { env, type ActionCtx } from "../_generated/server";
import { normalizeEmail } from "@mtg/protocol";
import { backendError } from "./errors";
import { testMode } from "./testMode";

export const CODE_PROVIDER_ID = "email-code";
export const CODE_DIGITS = 6;
export const CODE_MAX_AGE_SECONDS = 15 * 60;
const RESEND_URL = "https://api.resend.com/emails";

/** At most 5 codes per address per hour, so nobody can flood an inbox or the email quota. */
const limiter = new RateLimiter(components.rateLimiter, {
  codeEmail: { kind: "fixed window", rate: 5, period: HOUR },
});

/** A uniformly random code from the crypto source (rejection sampling, no modulo bias). */
export function randomCode(): string {
  const range = 10 ** CODE_DIGITS;
  const limit = 4_294_967_296 - (4_294_967_296 % range);
  const buf = new Uint32Array(1);
  let value = limit;
  while (value >= limit) {
    crypto.getRandomValues(buf);
    value = buf[0] ?? limit;
  }
  return String(value % range).padStart(CODE_DIGITS, "0");
}

export function codeEmail(code: string): { subject: string; text: string; html: string } {
  const minutes = CODE_MAX_AGE_SECONDS / 60;
  const subject = "Your Black Lotus sign-in code";
  const text =
    `Your Black Lotus sign-in code: ${code}\n\nIt expires in ${minutes} minutes. ` +
    "If you did not try to sign in, you can ignore this email.\n";
  const html =
    `<div style="font-family:system-ui,sans-serif;max-width:480px">` +
    `<p>Enter this code in Black Lotus to sign in:</p>` +
    `<p style="font-size:32px;letter-spacing:6px;font-weight:700">${code}</p>` +
    `<p>It expires in ${minutes} minutes. If you did not try to sign in, you can ignore this email.</p></div>`;
  return { subject, text, html };
}

/** An email address already in its normalised form (protocol's `EmailAddress`): one spelling, one account. */
function acceptableEmail(email: string): boolean {
  return normalizeEmail(email) === email;
}

const ResendError = z.object({ message: z.string() });

async function sendCode(ctx: ActionCtx, email: string, code: string): Promise<void> {
  // Convex Auth keys the account by the address exactly as first given, so the
  // client must send it normalised; refusing anything else keeps one account per person.
  if (!acceptableEmail(email)) throw backendError("EMAIL_INVALID");
  if (testMode(env)) {
    await ctx.runMutation(internal.testCodes.record, { email, code });
    return;
  }
  const limited = await limiter.limit(ctx, "codeEmail", { key: email });
  if (!limited.ok) throw backendError("RATE_LIMITED");
  const key = env.AUTH_RESEND_KEY?.trim();
  const from = env.MAIL_FROM?.trim();
  if (!key || !from) throw backendError("EMAIL_NOT_CONFIGURED");
  const res = await fetch(RESEND_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [email], ...codeEmail(code) }),
  });
  if (!res.ok) {
    // Resend explains a refusal (e.g. an invalid sender) in `message`; it never contains the key.
    const reason = ResendError.safeParse(await res.json().catch(() => null));
    const why = reason.success ? `: ${reason.data.message}` : ".";
    throw new Error(`Could not send the sign-in email: Resend answered ${res.status}${why}`);
  }
}

export const codeProvider = Email({
  id: CODE_PROVIDER_ID,
  maxAge: CODE_MAX_AGE_SECONDS,
  generateVerificationToken: () => Promise.resolve(randomCode()),
  // Convex Auth passes the action ctx as a second argument (its typings omit it).
  async sendVerificationRequest({ identifier, token }, ctx?: unknown) {
    await sendCode(ctx as ActionCtx, identifier, token);
  },
});

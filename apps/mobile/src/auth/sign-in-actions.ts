import { useAuthActions } from "@convex-dev/auth/react";
import { VaultError } from "@mtg/core";
import { normalizeEmail } from "@mtg/protocol";
import { ConvexError } from "convex/values";
import { useMemo } from "react";

/** Sign-in by emailed code (decision mtg-i1y.65), as the sign-in screen needs it. */
export interface SignInActions {
  /** Emails a code. Throws VaultError EMAIL_INVALID, CODE_RATE_LIMITED or EMAIL_NOT_CONFIGURED. */
  sendCode(email: string): Promise<void>;
  /** Signs in with the code. Throws VaultError CODE_WRONG when it does not work. */
  verifyCode(email: string, code: string): Promise<void>;
}

const SERVER_CODES = {
  EMAIL_INVALID: "EMAIL_INVALID",
  RATE_LIMITED: "CODE_RATE_LIMITED",
  EMAIL_NOT_CONFIGURED: "EMAIL_NOT_CONFIGURED",
} as const;

/** The backend's error code as the app's (rule 5); anything else passes through. */
function translate(error: unknown): unknown {
  if (!(error instanceof ConvexError)) return error;
  const code = (error.data as { code?: unknown } | null)?.code;
  return typeof code === "string" && code in SERVER_CODES
    ? new VaultError(SERVER_CODES[code as keyof typeof SERVER_CODES])
    : error;
}

/** The email as accounts are keyed (protocol's EmailAddress), or EMAIL_INVALID. */
function emailOf(input: string): string {
  const email = normalizeEmail(input);
  if (email === null) throw new VaultError("EMAIL_INVALID");
  return email;
}

export function useSignInActions(): SignInActions {
  const { signIn } = useAuthActions();
  return useMemo(
    () => ({
      async sendCode(input) {
        const email = emailOf(input);
        await signIn("email-code", { email }).catch((error: unknown) => {
          throw translate(error);
        });
      },
      async verifyCode(input, code) {
        const email = emailOf(input);
        // Convex Auth answers a wrong or expired code with a plain error or `signingIn: false`.
        const result = await signIn("email-code", { email, code: code.trim() }).catch(
          (error: unknown) => {
            const translated = translate(error);
            throw translated instanceof VaultError ? translated : new VaultError("CODE_WRONG");
          },
        );
        if (!result.signingIn) throw new VaultError("CODE_WRONG");
      },
    }),
    [signIn],
  );
}

import { z } from "zod";

/**
 * An email address as accounts are keyed: trimmed and lowercased, so one
 * person has one account however they type it (decision mtg-i1y.65). The app
 * normalises with this before asking for a code; the server refuses anything
 * that does not equal its own normalised form.
 */
export const EmailAddress = z.string().trim().toLowerCase().pipe(z.email());
export type EmailAddress = z.infer<typeof EmailAddress>;

/** The normalised address, or null if it is not an email address. */
export function normalizeEmail(input: string): EmailAddress | null {
  const parsed = EmailAddress.safeParse(input);
  return parsed.success ? parsed.data : null;
}

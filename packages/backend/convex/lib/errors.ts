import { ConvexError } from "convex/values";

/**
 * Expected failures the client can act on, sent as `ConvexError({ code })`.
 * The sync adapter turns them into the matching `VaultError` (rule 5).
 */
export type BackendErrorCode =
  | "NOT_SIGNED_IN"
  | "EVENT_INVALID"
  | "TOO_MANY_EVENTS"
  | "RATE_LIMITED"
  | "EMAIL_INVALID"
  | "EMAIL_NOT_CONFIGURED";

export function backendError(code: BackendErrorCode): ConvexError<{ code: BackendErrorCode }> {
  return new ConvexError({ code });
}

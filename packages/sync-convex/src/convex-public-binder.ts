import { VaultError } from "@mtg/core";
import { api } from "@mtg/backend/api";
import { PublicBinder } from "@mtg/protocol";

/** The backend call made here; the app passes its Convex client, signed in or not. */
export interface PublicBinderCaller {
  query(fn: typeof api.publicBinders.get, args: { binderId: string }): Promise<string | null>;
}

/**
 * The binder its owner made public under this id (decision mtg-i1y.122), read
 * from `packages/backend/convex/publicBinders.ts` and validated (rule 6).
 * PUBLIC_BINDER_NOT_FOUND when there is none: unknown or private.
 */
export async function loadPublicBinder(
  convex: PublicBinderCaller,
  binderId: string,
): Promise<PublicBinder> {
  const answer = await convex.query(api.publicBinders.get, { binderId });
  if (answer === null) throw new VaultError("PUBLIC_BINDER_NOT_FOUND");
  let sent: unknown;
  try {
    sent = JSON.parse(answer);
  } catch {
    throw new VaultError("PUBLIC_BINDER_NOT_REACHED");
  }
  const binder = PublicBinder.safeParse(sent);
  if (!binder.success) throw new VaultError("PUBLIC_BINDER_NOT_REACHED");
  return binder.data;
}

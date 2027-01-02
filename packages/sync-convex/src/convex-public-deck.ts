import { VaultError } from "@mtg/core";
import { api } from "@mtg/backend/api";
import { PublicDeck } from "@mtg/protocol";

/** The backend call made here; the app passes its Convex client, signed in or not. */
export interface PublicDeckCaller {
  query(fn: typeof api.publicDecks.get, args: { deckId: string }): Promise<string | null>;
}

/**
 * The deck its owner made public under this id (decision mtg-i1y.119), read
 * from `packages/backend/convex/publicDecks.ts` and validated (rule 6).
 * PUBLIC_DECK_NOT_FOUND when there is none: unknown, private or deleted.
 */
export async function loadPublicDeck(
  convex: PublicDeckCaller,
  deckId: string,
): Promise<PublicDeck> {
  const answer = await convex.query(api.publicDecks.get, { deckId });
  if (answer === null) throw new VaultError("PUBLIC_DECK_NOT_FOUND");
  let sent: unknown;
  try {
    sent = JSON.parse(answer);
  } catch {
    throw new VaultError("PUBLIC_DECK_NOT_REACHED");
  }
  const deck = PublicDeck.safeParse(sent);
  if (!deck.success) throw new VaultError("PUBLIC_DECK_NOT_REACHED");
  return deck.data;
}

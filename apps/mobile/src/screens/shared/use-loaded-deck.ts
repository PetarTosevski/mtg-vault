import { isVaultError } from "@mtg/core";
import type { PublicDeck } from "@mtg/protocol";
import { useEffect, useState } from "react";
import type { LoadShared } from "../../load-deck.ts";

/** A public deck being loaded by its id: the deck, or why there is none to show. */
export type LoadedDeck = PublicDeck | "loading" | "missing" | "failed";

export function useLoadedDeck(load: LoadShared, deckId: string): LoadedDeck {
  const [loaded, setLoaded] = useState<{ id: string; deck: PublicDeck | "missing" | "failed" }>();
  useEffect(() => {
    let live = true;
    load(deckId).then(
      (deck) => {
        if (live) setLoaded({ id: deckId, deck });
      },
      (error: unknown) => {
        const missing = isVaultError(error) && error.code === "PUBLIC_DECK_NOT_FOUND";
        if (!missing) console.warn("The public deck could not be loaded.", error);
        if (live) setLoaded({ id: deckId, deck: missing ? "missing" : "failed" });
      },
    );
    return () => {
      live = false;
    };
  }, [load, deckId]);
  return loaded?.id === deckId ? loaded.deck : "loading";
}

/** What to say instead of a deck that is not there. */
export const NO_DECK = {
  loading: "Loading the deck…",
  missing: "There is no public deck at this link. Its owner may have made it private.",
  failed: "The deck could not be loaded. Check your connection and try again.",
} as const;

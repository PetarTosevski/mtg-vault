import { didGoldfish, newGoldfish, playGoldfish, undidGoldfish } from "@mtg/core";
import type { DeckState, GoldfishGame } from "@mtg/core";
import type { GoldfishAction, GoldfishRecord } from "@mtg/protocol";
import { useEffect, useMemo, useState } from "react";

/** Any number will do: the game is the same from the same seed, and the seed is stored with it. */
const newSeed = () => Math.floor(Math.random() * 0x100000000);
import { useVault } from "../../vault-context.tsx";
import { partOf, useListDeck } from "../decks/use-list-deck.ts";

/** The cards a deck is played with: its copies, proxies and listed cards, none of those beside it. */
export function useDeckCards(deck: DeckState): GoldfishRecord["cards"] | null {
  const { vault } = useVault();
  const list = useListDeck(deck);
  if (!list.ready) return null;
  const held = vault
    .copiesInDeck(deck.id)
    .filter((copy) => partOf(copy) !== "side")
    .map((copy) => ({ printingId: copy.printingId, command: partOf(copy) !== "main" }));
  const listed = list.filled.lines
    .filter((line) => line.part !== "side")
    .flatMap((line) => {
      const card = list.cardOf(line.oracleId);
      const entry = card ? [{ printingId: card.id, command: line.part !== "main" }] : [];
      return Array.from({ length: line.proxied + line.missing }, () => entry).flat();
    });
  return [...held, ...listed];
}

export interface Goldfish {
  readonly game: GoldfishGame;
  /** Whether anything was done that can be taken back. */
  readonly canUndo: boolean;
  readonly act: (action: GoldfishAction) => void;
  readonly undo: () => void;
  /** A new game of the deck as it is now. */
  readonly restart: () => void;
}

/**
 * The deck's game on this device: the one left earlier, or a new one. Null
 * while it loads, or while the deck has no cards to deal.
 */
export function useGoldfish(
  deck: DeckState,
  cards: GoldfishRecord["cards"] | null,
): Goldfish | null {
  const { games } = useVault();
  const [loaded, setLoaded] = useState<{ record: GoldfishRecord | null } | null>(null);

  useEffect(() => {
    let live = true;
    games.load(deck.id).then(
      (record) => {
        if (live) setLoaded({ record });
      },
      (error: unknown) => {
        console.error(error);
        if (live) setLoaded({ record: null });
      },
    );
    return () => {
      live = false;
    };
  }, [games, deck.id]);

  /** The shuffle of the game dealt when the device keeps none. */
  const [seed] = useState(newSeed);
  const commander = deck.format === "commander";
  const fresh = (from: number): GoldfishRecord | null =>
    cards && cards.length > 0
      ? newGoldfish({
          deckId: deck.id,
          cards,
          seed: from,
          life: commander ? 40 : 20,
          freeMulligan: commander,
        })
      : null;
  const cardsKey = JSON.stringify(cards);
  const dealt = useMemo(
    () => fresh(seed),
    // The deck's cards by value: the array is new on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seed, deck.id, commander, cardsKey],
  );
  const record = loaded ? (loaded.record ?? dealt) : null;
  const game = useMemo(() => (record ? playGoldfish(record) : null), [record]);
  if (!record || !game) return null;
  const put = (next: GoldfishRecord) => {
    setLoaded({ record: next });
    games.save(next).catch((error: unknown) => console.error(error));
  };
  return {
    game,
    canUndo: record.actions.length > 0,
    act: (action) => put(didGoldfish(record, action)),
    undo: () => put(undidGoldfish(record)),
    restart: () => {
      const next = fresh(newSeed());
      if (next) put(next);
    },
  };
}

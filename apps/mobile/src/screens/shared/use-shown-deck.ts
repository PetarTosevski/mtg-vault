import { combosPlayed } from "@mtg/core";
import type { CardCatalog, ShownCard } from "@mtg/core";
import type { PublicDeck, TwoCardCombo } from "@mtg/protocol";
import { useEffect, useState } from "react";

/** A public deck's cards as this device's card list knows them. */
export interface ShownDeck {
  readonly cards: readonly ShownCard[];
  /** Cards the card list does not have: they are in the deck, but cannot be shown. */
  readonly unknown: number;
  /** The two-card combos it can play; none while the card list does not say which cards combine. */
  readonly combos: readonly TwoCardCombo[];
}

async function show(deck: PublicDeck, catalog: CardCatalog): Promise<ShownDeck> {
  let unknown = 0;
  const cards: ShownCard[] = [];
  for (const card of deck.cards) {
    const { part, count } = card;
    let printing;
    if ("printingId" in card) printing = await catalog.getPrinting(card.printingId);
    else {
      const [newest] = await catalog.printingsOf(card.oracleId);
      // Found by name, a card comes as the printing the card list shows by default.
      const usual = newest && (await catalog.findByName(newest.name));
      printing = usual?.oracleId === card.oracleId ? usual : newest;
    }
    if (!printing) {
      unknown += count;
      continue;
    }
    const rules = await catalog.rulesOf(printing.id);
    cards.push({ printing, rules, part, count, finish: "finish" in card ? card.finish : null });
  }
  const played = cards.filter((card) => card.part !== "side");
  const ids = (some: readonly ShownCard[]) => [
    ...new Set(some.map((card) => card.printing.oracleId)),
  ];
  const held = (await catalog.combosAmong(ids(played))) ?? [];
  const combos = combosPlayed(held, ids(played.filter((card) => card.part === "commander")));
  return { cards, unknown, combos };
}

/**
 * Looks a public deck's cards up in `catalog`, again when another card list
 * arrives (`listVersion` changes); null until the lookup is back, and while
 * there is no card list yet (`listVersion` null).
 */
export function useShownDeck(
  deck: PublicDeck | null,
  catalog: CardCatalog,
  listVersion: string | null,
): ShownDeck | null {
  const [found, setFound] = useState<{ of: PublicDeck; list: string; shown: ShownDeck } | null>(
    null,
  );
  useEffect(() => {
    if (!deck || listVersion === null) return;
    let live = true;
    void show(deck, catalog).then((shown) => {
      if (live) setFound({ of: deck, list: listVersion, shown });
    });
    return () => {
      live = false;
    };
  }, [deck, catalog, listVersion]);
  return found && found.of === deck && found.list === listVersion ? found.shown : null;
}

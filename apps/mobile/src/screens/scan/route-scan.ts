import { aboveBulkLine, copyPrice, filingPlace, wishesFilledBy } from "@mtg/core";
import type { CardCatalog, ScannedCard, Vault } from "@mtg/core";
import type {
  CardPrinting,
  CopyAttributes,
  DeckId,
  IntakeDestination,
  PriceMarket,
  WishId,
} from "@mtg/protocol";
import { everyPrinting } from "../../use-printings.ts";

/** A deck that wished for a scanned card, and the wish. */
export interface Wanted {
  readonly wishId: WishId;
  readonly deckId: DeckId;
}

/** Where a scanned card goes, or the decks the user has to choose between. */
export type Route = Pick<ScannedCard, "to" | "fills"> | { readonly ask: readonly Wanted[] };

/**
 * Where a scanned card goes (tracer P4, decisions mtg-i1y.36, .42): to the
 * deck that wished for it, asking when several did; else, when the user has
 * scanning follow the filing rules, the best place whose rule fits it; else
 * the place chosen for scanned cards. A wish for no deck is filled wherever
 * the card goes.
 */
export async function routeScan(
  { vault, catalog }: { vault: Vault; catalog: CardCatalog },
  printing: CardPrinting,
  attributes: CopyAttributes,
  how: { byRules: boolean; source: PriceMarket },
): Promise<Route> {
  const { source } = how;
  const all = await everyPrinting(catalog, printing.oracleId);
  const card = { printing, condition: attributes.condition };
  const filled = all ? wishesFilledBy(vault.wishes(), card, all, source) : [];
  const live = new Set(vault.decks().map((deck) => deck.id));
  const wanted = new Map<DeckId, Wanted>();
  for (const { id: wishId, decks } of filled)
    for (const deckId of decks)
      if (live.has(deckId) && !wanted.has(deckId)) wanted.set(deckId, { wishId, deckId });
  const [only, ...others] = wanted.values();
  const to = await placeOf({ vault, catalog }, printing, attributes, how);
  if (only) return others.length > 0 ? { ask: [only, ...others] } : { to, fills: only };
  const [loose] = filled;
  return { to, ...(loose && { fills: { wishId: loose.id, deckId: null } }) };
}

async function placeOf(
  { vault, catalog }: { vault: Vault; catalog: CardCatalog },
  printing: CardPrinting,
  { finish }: CopyAttributes,
  { byRules, source }: { byRules: boolean; source: PriceMarket },
): Promise<IntakeDestination> {
  const chosen = vault.destinationFor("scan");
  if (!byRules) return chosen;
  const [rules, text] = await Promise.all([
    catalog.rulesOf(printing.id),
    catalog.textOf(printing.id),
  ]);
  if (!rules || !text) return chosen;
  const filed = filingPlace(
    {
      colours: text.colours,
      typeLine: rules.typeLine,
      rarity: printing.rarity,
      foil: finish !== "nonfoil",
    },
    { binders: vault.binders(), boxes: vault.boxes() },
    aboveBulkLine(copyPrice(printing, source, finish)),
  );
  return filed ?? chosen;
}

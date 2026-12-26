import { fillList } from "@mtg/core";
import type { CopyState, DeckState, FilledList } from "@mtg/core";
import type { CardPrinting, DeckPart, OracleId, PrintingId } from "@mtg/protocol";
import { useCards, usePrintings } from "../../use-printings.ts";
import { useVault } from "../../vault-context.tsx";

/** A deck's list as shown: its lines filled by real copies (tracer 8c) and proxies (C3), and how to name its cards. */
export interface ListDeck {
  readonly filled: FilledList;
  /** A card's oracle id, for every copy in the collection the card list knows. */
  readonly oracleOf: (id: PrintingId) => OracleId | undefined;
  /** The printing of a copy in the collection; undefined while the card list lacks it. */
  readonly printingOf: (copy: CopyState) => CardPrinting | undefined;
  /** A printing of a listed card (its newest), to show one the user may not own. */
  readonly cardOf: (id: OracleId) => CardPrinting | undefined;
  /** False until the card list has answered for every copy and listed card. */
  readonly ready: boolean;
  /** Cards of the deck in a part: real copies (listed or not), proxies and missing ones. */
  readonly count: (part: DeckPart) => number;
}

export const partOf = (copy: CopyState): DeckPart =>
  copy.location.kind === "deck" ? copy.location.part : "main";

export function useListDeck(deck: DeckState): ListDeck {
  const { vault } = useVault();
  const copies = vault.copies();
  const printings = usePrintings(deck.deckKind === "list" ? copies.map((c) => c.printingId) : []);
  const cards = useCards([...deck.lines, ...deck.proxies].map((line) => line.oracleId));
  const oracleOf = (id: PrintingId) => printings?.get(id)?.oracleId;
  const filled = fillList(deck, copies, oracleOf);
  return {
    filled,
    oracleOf,
    printingOf: (copy) => printings?.get(copy.printingId),
    cardOf: (id) => cards?.get(id),
    ready: printings !== null && cards !== null,
    count: (part) =>
      filled.unlisted.filter((copy) => partOf(copy) === part).length +
      filled.lines
        .filter((line) => line.part === part)
        .reduce((sum, line) => sum + line.copies.length + line.proxied + line.missing, 0),
  };
}

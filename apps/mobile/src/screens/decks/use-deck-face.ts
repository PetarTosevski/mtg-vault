import type { DeckState } from "@mtg/core";
import type { DeckPart, PrintingId } from "@mtg/protocol";
import { useCardRules } from "../../use-card-rules.ts";
import { useVault } from "../../vault-context.tsx";
import { hasSlots } from "./formats.ts";
import { partOf, useListDeck } from "./use-list-deck.ts";

/** The pictures that stand for a deck (tracer 8h). */
export interface DeckFaces {
  /** The card picked as its face, while it is in the deck; null in formats with slots. */
  readonly face: PrintingId | null;
  /** Companions kept beside the deck, owned or listed; their conditions are not checked. */
  readonly companions: readonly PrintingId[];
  /** One printing of each card the user can pick as the face. */
  readonly choices: readonly PrintingId[];
}

export function useDeckFace(deck: DeckState): DeckFaces {
  const { vault } = useVault();
  const list = useListDeck(deck);
  const inDeck = vault.copiesInDeck(deck.id);
  const printingsIn = (part: DeckPart): PrintingId[] => [
    ...new Set([
      ...inDeck.filter((copy) => partOf(copy) === part).map((copy) => copy.printingId),
      ...list.filled.lines
        .filter((line) => line.part === part && line.missing + line.proxied > 0)
        .flatMap((line) => list.cardOf(line.oracleId)?.id ?? []),
    ]),
  ];
  const main = printingsIn("main");
  const side = printingsIn("side");
  const rules = useCardRules([...main, ...side]);
  const { face } = deck;
  const stillIn =
    face !== null &&
    main.some((id) => id === face.printingId || rules?.get(id)?.oracleId === face.oracleId);
  return {
    face: stillIn && !hasSlots(deck.format) ? face.printingId : null,
    companions: side.filter((id) => rules?.get(id)?.companion),
    choices: main,
  };
}

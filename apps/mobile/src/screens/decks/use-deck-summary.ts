import { deckTarget } from "@mtg/core";
import type { DeckState } from "@mtg/core";
import type { PrintingId } from "@mtg/protocol";
import { useCardRules } from "../../use-card-rules.ts";
import { useVault } from "../../vault-context.tsx";
import { useDeckFace } from "./use-deck-face.ts";
import { partOf, useListDeck } from "./use-list-deck.ts";

/** A deck at a glance, for the lists that lead to it. */
export interface DeckSummary {
  /** The commander or Oathbreaker, owned or listed, else the card picked as its face. */
  readonly faces: readonly PrintingId[];
  readonly companions: readonly PrintingId[];
  /** The colours of its commander, as letters in WUBRG order; "" without one. */
  readonly colours: string;
  /** Real cards of a list deck out of those listed ("91/100"), or a built deck's cards out of its size. */
  readonly counter: string;
  /** The same as a share from 0 to 1. */
  readonly share: number;
}

export function useDeckSummary(deck: DeckState): DeckSummary {
  const { vault } = useVault();
  const list = useListDeck(deck);
  const { face, companions } = useDeckFace(deck);
  const inDeck = vault.copiesInDeck(deck.id).filter((copy) => partOf(copy) !== "side");
  const leaders = [
    ...inDeck.filter((copy) => partOf(copy) === "commander").map((copy) => copy.printingId),
    ...list.filled.lines
      .filter((line) => line.part === "commander" && line.missing > 0)
      .flatMap((line) => list.cardOf(line.oracleId)?.id ?? []),
  ];
  const rules = useCardRules(leaders);
  const identity = new Set(leaders.flatMap((id) => [...(rules?.get(id)?.identity ?? "")]));

  const slotted = inDeck.filter((copy) => partOf(copy) !== "main").length;
  const target = deckTarget(deck.format, 0);
  const whole =
    deck.deckKind === "list"
      ? list.count("main") + list.count("commander") + list.count("signature")
      : target === null
        ? null
        : target + slotted;
  return {
    faces: [...new Set([...leaders, ...(face ? [face] : [])])],
    companions,
    colours: [..."WUBRG"].filter((colour) => identity.has(colour)).join(""),
    counter: whole === null ? String(inDeck.length) : `${inDeck.length}/${whole}`,
    share: whole === null || whole === 0 ? 0 : Math.min(1, inDeck.length / whole),
  };
}

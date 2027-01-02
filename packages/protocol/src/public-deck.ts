import { z } from "zod";
import { Finish } from "./copy.ts";
import {
  Bracket,
  CardRoleChoice,
  DeckDescription,
  DeckFormat,
  DeckHighlights,
  DeckKind,
  DeckRoles,
  PlaceName,
} from "./events.ts";
import { DeckId, OracleId, PrintingId } from "./ids.ts";
import { DeckFace, DeckPart } from "./location.ts";
import { Username } from "./username.ts";

/*
 * A deck as anyone with its link sees it (decision mtg-i1y.119): what it is
 * and its cards, and its owner's username. Nothing else about its owner, where a copy came from, its
 * condition, what was paid for it, or any other card of the collection.
 */

export const PUBLIC_DECK_VERSION = 1;

/** The most lines a public deck is sent with. */
export const MAX_PUBLIC_DECK_CARDS = 1000;

/**
 * Some of a deck's cards in one of its parts: real copies of a printing in a
 * finish, or a card without a printing (a list deck's line, a proxy).
 */
export const PublicDeckCard = z.union([
  z.strictObject({
    printingId: PrintingId,
    finish: Finish,
    part: DeckPart,
    count: z.int().positive(),
  }),
  z.strictObject({ oracleId: OracleId, part: DeckPart, count: z.int().positive() }),
]);
export type PublicDeckCard = z.infer<typeof PublicDeckCard>;

export const PublicDeck = z.strictObject({
  schemaVersion: z.literal(PUBLIC_DECK_VERSION),
  id: DeckId,
  name: PlaceName,
  format: DeckFormat,
  deckKind: DeckKind,
  description: DeckDescription,
  roles: DeckRoles,
  bracket: Bracket.nullable(),
  face: DeckFace.nullable(),
  tokens: z.array(PrintingId),
  /** The cards its owner picked to show off; none when the viewer's app picks. */
  highlights: DeckHighlights,
  /**
   * The roles its owner corrected, so its figures count as theirs do. Left out
   * when there are none: an app from before they existed can then still read the deck.
   */
  cardRoles: z.array(CardRoleChoice).optional(),
  /** Its owner's username; null for an owner who has none yet. */
  by: Username.nullable(),
  cards: z.array(PublicDeckCard).max(MAX_PUBLIC_DECK_CARDS),
});
export type PublicDeck = z.infer<typeof PublicDeck>;

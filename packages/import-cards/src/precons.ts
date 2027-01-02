import { VaultError } from "@mtg/core";
import { MtgjsonDeckFile, PreconList } from "@mtg/protocol";
import type { Finish, ImportPart, ImportRow, PreconCard } from "@mtg/protocol";
import { PLAIN_COPY, PLAIN_DETAILS, sortRow } from "./format.ts";
import type { ReadImport, UnreadLine } from "./format.ts";
import type { DeckSource } from "./links/site.ts";

/*
 * Preconstructed products (decision mtg-i1y.116): picked from a list, their
 * cards then come in as any imported deck's or pile's do. The data is
 * MTGJSON's; its kinds ("Commander Deck", "Jumpstart") are sorted into the
 * three groups the picker asks about first.
 */

/** What the picker asks first: a Commander deck, a 60-card deck, or any other product. */
export type PreconGroup = "commander" | "sixty" | "other";
export const PRECON_GROUPS: readonly PreconGroup[] = ["commander", "sixty", "other"];

export interface Precon {
  /** Its file at MTGJSON. */
  readonly id: string;
  readonly name: string;
  /** MTGJSON's kind, shown as it is: "Commander Deck", "Secret Lair Drop". */
  readonly type: string;
  /** Its set's code, upper case. */
  readonly set: string;
  /** YYYY-MM-DD; "" when unknown. */
  readonly released: string;
  readonly group: PreconGroup;
}

const COMMANDER = new Set(["Commander Deck", "Brawl Deck"]);
/** The kinds that are a deck of about sixty cards (measured over MTGJSON's files of 2027-01-01). */
const SIXTY = new Set([
  "Advanced Deck",
  "Archenemy Deck",
  "Arena Starter Kit",
  "Challenge Deck",
  "Challenger Deck",
  "Clash Pack",
  "Duel Deck",
  "Duel Of The Planeswalkers Deck",
  "Enhanced Deck",
  "Event Deck",
  "Game Night Deck",
  "Guild Kit",
  "Intro Pack",
  "Modern Event Deck",
  "Pioneer Challenger Deck",
  "Planechase Deck",
  "Planeswalker Deck",
  "Premium Deck",
  "Pro Tour Deck",
  "Spellslinger Starter Kit",
  "Starter Kit",
  "Theme Deck",
  "World Championship Deck",
]);
/** Products of the computer games: no cards to put in a vault. */
const DIGITAL = /^(MTGO |Arena (Starter|Promotional) Deck$|Historic Brawl |Shandalar |Enemy Deck$)/;

/** The group a kind is picked under; null for one that is no paper product. A new kind is "other". */
export function preconGroup(type: string): PreconGroup | null {
  if (DIGITAL.test(type)) return null;
  if (COMMANDER.has(type)) return "commander";
  return SIXTY.has(type) ? "sixty" : "other";
}

/** Reads the server's list (rule 6), newest first; throws PRECONS_NOT_LOADED. */
export function readPreconList(answer: unknown): Precon[] {
  const list = PreconList.safeParse(answer);
  if (!list.success) throw new VaultError("PRECONS_NOT_LOADED");
  return list.data.precons
    .flatMap(([id, name, type, set, released]) => {
      const group = preconGroup(type);
      return group ? [{ id, name, type, set: set.toUpperCase(), released, group }] : [];
    })
    .sort((a, b) => b.released.localeCompare(a.released) || a.name.localeCompare(b.name));
}

/** The products of a group whose name, kind or set has every word typed; all of the group for none. */
export function searchPrecons(
  precons: readonly Precon[],
  group: PreconGroup,
  text: string,
): Precon[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return precons.filter((precon) => {
    if (precon.group !== group) return false;
    const hay = `${precon.name} ${precon.type} ${precon.set}`.toLowerCase();
    return words.every((word) => hay.includes(word));
  });
}

/** Where a product's cards are asked for: our server, which asks MTGJSON. */
export const preconSource = (precon: Precon): DeckSource => ({
  from: "server",
  site: "mtgjson",
  id: precon.id,
});

function finishOf(card: PreconCard): Finish {
  if (card.isEtched) return "etched";
  if (!card.isFoil) return "nonfoil";
  // A few cards that come only etched are marked foil.
  const finishes = card.finishes ?? ["foil"];
  return !finishes.includes("foil") && finishes.includes("etched") ? "etched" : "foil";
}

/**
 * Reads a product's cards as the server passes them on (rule 6); throws
 * PRECONS_NOT_LOADED. A deck's commander, main deck and sideboard are its
 * rows; any other product is a pile of cards. Tokens are apart.
 */
export function readPrecon(answer: unknown, precon: Precon): ReadImport {
  const file = MtgjsonDeckFile.safeParse(answer);
  if (!file.success) throw new VaultError("PRECONS_NOT_LOADED");
  const { commander = [], mainBoard, sideBoard = [], tokens = [] } = file.data.data;
  const unread: UnreadLine[] = [];
  let line = 0;
  const rowsOf = (cards: readonly PreconCard[], part: ImportPart): ImportRow[] => {
    const rows: ImportRow[] = [];
    for (const card of cards) {
      line += 1;
      sortRow(
        {
          line,
          text: `${card.count} ${card.name} (${card.setCode.toUpperCase()}) ${card.number}`,
          count: card.count,
          name: card.name,
          printingId: card.identifiers.scryfallId ?? null,
          set: card.setCode.toLowerCase(),
          collectorNumber: card.number,
          part,
          attributes: { ...PLAIN_COPY, finish: finishOf(card) },
          details: PLAIN_DETAILS,
        },
        rows,
        unread,
      );
    }
    return rows;
  };
  const isDeck = precon.group !== "other";
  const rows = [
    ...rowsOf(commander, isDeck ? "commander" : "main"),
    ...rowsOf(mainBoard, "main"),
    ...rowsOf(sideBoard, isDeck ? "side" : "main"),
  ];
  return {
    kind: isDeck ? "deck" : "collection",
    deckName: precon.name,
    rows,
    tokens: rowsOf(tokens, "main"),
    unread,
  };
}

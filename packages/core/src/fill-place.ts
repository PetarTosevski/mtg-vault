import type {
  CardPrinting,
  CardRules,
  CardText,
  Finish,
  PlaceScheme,
  PriceSnapshot,
} from "@mtg/protocol";
import type { CopyState } from "./collection.ts";
import { fitsScheme, sectionFor } from "./place-schemes.ts";
import type { FiledCard } from "./place-schemes.ts";
import { BULK_LINE } from "./prices.ts";

/*
 * Filling a binder or a box with the waiting cards its scheme is for (tracer
 * B1, decision mtg-i1y.125): one press moves every blue uncommon in Unfiled to
 * the blue uncommons box. This only plans; `Vault.fillPlace` moves them.
 */

/** A copy in Unfiled, with what the card list and the chosen market say about it; undefined when they say nothing. */
export interface WaitingCopy {
  readonly copy: CopyState;
  readonly card: FiledCard | undefined;
  readonly price: PriceSnapshot | undefined;
}

/** What filing asks about a copy, from the card list's three answers; undefined when one is missing. */
export function filedCard(
  printing: CardPrinting | undefined,
  rules: CardRules | undefined,
  text: CardText | undefined,
  finish: Finish,
): FiledCard | undefined {
  if (!printing || !rules || !text) return undefined;
  return {
    colours: text.colours,
    typeLine: rules.typeLine,
    rarity: printing.rarity,
    foil: finish !== "nonfoil",
  };
}

/** Why a card the scheme is for stays in Unfiled; "unknown" is one nobody can say that of. */
export type StayReason =
  /** This device's card list does not know it. */
  | "unknown"
  | "lent"
  /** For sale or trade, signed, altered, misprinted or graded: not for bulk. */
  | "set-apart"
  | "no-price"
  /** Not below the bulk line. */
  | "price"
  /** The box has sections and none is for it. */
  | "section";

/** A place to fill; one still being made has its sections by name only. */
export interface PlaceToFill<S extends { readonly name: string }> {
  readonly kind: "binder" | "box";
  readonly scheme: PlaceScheme;
  readonly sections: readonly S[];
}

export interface FillPlan<S> {
  /** The copies to move, each with its section in a box that has them. */
  readonly moving: readonly { readonly copy: CopyState; readonly section: S | null }[];
  readonly staying: ReadonlyMap<StayReason, readonly CopyState[]>;
}

/**
 * The waiting cards a place's scheme is for. A box is for bulk: it takes only
 * cards with a price below the bulk line, so a card without one is never
 * taken for a cheap one. A binder takes them whatever they are worth.
 */
export function planFill<S extends { readonly name: string }>(
  waiting: readonly WaitingCopy[],
  place: PlaceToFill<S>,
): FillPlan<S> {
  const moving: { copy: CopyState; section: S | null }[] = [];
  const staying = new Map<StayReason, CopyState[]>();
  for (const one of waiting) {
    const { copy, card } = one;
    if (card && !fitsScheme(place.scheme, card)) continue;
    const section = card && place.kind === "box" ? sectionFor(card, place) : undefined;
    const why =
      heldBack(one, place.kind) ?? (place.sections.length > 0 && !section ? "section" : null);
    if (why === null) {
      moving.push({ copy, section: section ?? null });
      continue;
    }
    const others = staying.get(why);
    if (others) others.push(copy);
    else staying.set(why, [copy]);
  }
  return { moving, staying };
}

function heldBack(
  { copy, card, price }: WaitingCopy,
  kind: PlaceToFill<never>["kind"],
): StayReason | null {
  const { marks, details } = copy;
  if (!card) return "unknown";
  if (marks.lent) return "lent";
  if (kind === "binder") return null;
  const apart =
    marks.forSale !== null ||
    marks.forTrade ||
    details.signed ||
    details.altered ||
    details.misprint ||
    details.grading !== null;
  if (apart) return "set-apart";
  if (!price) return "no-price";
  return price.amount < BULK_LINE ? null : "price";
}

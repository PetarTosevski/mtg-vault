/*
 * The sizes of the goldfish table (decision mtg-i1y.124): everything fits the
 * screen, whatever its shape, without scrolling. A phone on its side is the
 * shape it is made for; held upright the hand takes the full width below.
 */

/** Height over width of a card. */
export const CARD = 1.395;
/** How much of a card in hand stands above the screen's edge. */
const SHOWN = 0.55;
export const HEADER = 44;
export const GAP = 6;

export interface TableSizes {
  /** Wider than high: the hand lies between the command zone and the piles. */
  readonly sideways: boolean;
  readonly field: number;
  readonly hand: number;
  readonly pile: number;
  /** A card in hand that is picked, to read. */
  readonly raised: number;
  readonly left: number;
  readonly right: number;
  readonly center: number;
  /** The width the hand may take, and the height it stands above the edge. */
  readonly handRoom: number;
  readonly handShown: number;
  /** What floats and the turn's buttons: beside the hand, or a strip above it. */
  readonly side: number;
  readonly strip: number;
  /** Rows of cards the battlefield holds. */
  readonly rows: number;
}

export function tableSizes(width: number, height: number, opening: boolean): TableSizes {
  const sideways = width > height;
  const strip = sideways ? 0 : 52;
  const tall = (height - HEADER - strip - 5 * GAP) / (2 * CARD + 1.3 * CARD * SHOWN);
  const field = Math.round(Math.max(40, Math.min(tall, width * (sideways ? 0.11 : 0.165), 120)));
  const hand = Math.round(field * 1.3);
  const handShown = Math.round(hand * CARD * (opening ? 1 : SHOWN));
  // Upright, the life total stands above the piles.
  const columns = height - strip - (sideways ? 0 : handShown + HEADER);
  const pile = Math.round(Math.min(field, (columns - 6 * GAP) / (2 * CARD + 1)));
  const left = Math.max(field, 74) + 2 * GAP;
  const right = Math.round(pile * CARD) + 2 * GAP;
  const center = width - left - right;
  const side = sideways ? 104 : 0;
  const fieldHeight = height - HEADER - strip - handShown - 2 * GAP;
  return {
    sideways,
    field,
    hand,
    pile,
    raised: Math.round(Math.min(220, (height * 0.62) / CARD, width * 0.5)),
    left,
    right,
    center,
    handRoom: sideways ? center - 2 * side : width - 2 * GAP,
    handShown,
    side,
    strip,
    rows: Math.max(2, Math.floor(fieldHeight / (field * CARD + GAP))),
  };
}

/** Cards in at most `rows` rows of a width that holds `fit` side by side; a fuller row overlaps. */
export function inRows<T>(cards: readonly T[], fit: number, rows: number): T[][] {
  const each = Math.max(fit, Math.ceil(cards.length / rows));
  const made: T[][] = [];
  for (let at = 0; at < cards.length; at += each) made.push(cards.slice(at, at + each));
  return made;
}

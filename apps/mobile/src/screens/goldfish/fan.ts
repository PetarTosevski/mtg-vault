import { CARD } from "./layout.ts";

/*
 * A hand of cards held as in Duality Heart (decision mtg-i1y.124): each card
 * turns 7 degrees a step from the middle and drops by the square of its
 * distance from it. Made for its 160-wide cards and hands of five: here the
 * drop shrinks with the card, and a large hand turns less a card.
 */

const STEP_DEG = 7;
const DROP = 7 / 160;
/** How far a whole hand turns at most, from its first card to its last. */
const MOST_DEG = 36;
/** Duality Heart's cards lie a quarter over each other. */
const STEP_WIDTH = 0.75;
/** The point a card turns around, as a share of its height from its top: below the card. */
export const TURNS_AT = 1.2;

/** A card's place in the fan. */
interface FanPlace {
  readonly left: number;
  readonly top: number;
  readonly degrees: number;
}

/** Where card `at` of `count` lies in a hand `room` wide. */
export function fanPlace(at: number, count: number, cardWidth: number, room: number): FanPlace {
  const gaps = Math.max(1, count - 1);
  const turn = Math.min(STEP_DEG, MOST_DEG / gaps);
  // Turned around a point below it, the last card swings outward: it still has to lie in the room.
  const end = count > 1 ? ((turn * gaps) / 2) * (Math.PI / 180) : 0;
  const swing = Math.sin(end) * cardWidth * CARD * (TURNS_AT - 0.5);
  const step = Math.min(cardWidth * STEP_WIDTH, Math.max(0, room - cardWidth - 2 * swing) / gaps);
  const off = at - (count - 1) / 2;
  return {
    left: room / 2 + off * step - cardWidth / 2,
    top: off * off * DROP * cardWidth * (turn / STEP_DEG) ** 2,
    degrees: off * turn,
  };
}

import { z } from "zod";
import { CopyAttributes } from "./copy.ts";
import { PlaceName } from "./events.ts";
import { BinderId, PrintingId } from "./ids.ts";
import { BinderPocket } from "./location.ts";
import { Username } from "./username.ts";

/*
 * A binder as anyone with its link sees it (decision mtg-i1y.122): its name, its
 * owner's username, and its cards in their pockets, each with its finish,
 * condition and language. Nothing of what was paid for a copy, its notes, its
 * marks, where it came from, or any other card of the collection.
 */

export const PUBLIC_BINDER_VERSION = 1;

/** The most cards a public binder is sent with. */
export const MAX_PUBLIC_BINDER_CARDS = 3000;

const { page, row, column } = BinderPocket.shape;

export const PublicBinderCard = z.strictObject({
  printingId: PrintingId,
  ...CopyAttributes.shape,
  page,
  row,
  column,
});
export type PublicBinderCard = z.infer<typeof PublicBinderCard>;

export const PublicBinder = z.strictObject({
  schemaVersion: z.literal(PUBLIC_BINDER_VERSION),
  id: BinderId,
  name: PlaceName,
  /** Its owner's username; null for an owner who has none yet. */
  by: Username.nullable(),
  /** In the order of its pages. */
  cards: z.array(PublicBinderCard).max(MAX_PUBLIC_BINDER_CARDS),
  /** It holds more cards than are sent. */
  more: z.boolean(),
});
export type PublicBinder = z.infer<typeof PublicBinder>;

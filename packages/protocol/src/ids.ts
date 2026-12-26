import { z } from "zod";

/** Scryfall printing id: identifies one printing; every physical copy has one (rule 10, D6). */
export const PrintingId = z.uuid().brand<"PrintingId">();
export type PrintingId = z.infer<typeof PrintingId>;

/** Scryfall oracle id: "the same card" across printings (rule 10, D6). */
export const OracleId = z.uuid().brand<"OracleId">();
export type OracleId = z.infer<typeof OracleId>;

/** One physical copy in the collection. */
export const CopyId = z.uuid().brand<"CopyId">();
export type CopyId = z.infer<typeof CopyId>;

/** One event in the collection's log; the idempotency key (rule 11). */
export const EventId = z.uuid().brand<"EventId">();
export type EventId = z.infer<typeof EventId>;

/** A binder the user created. */
export const BinderId = z.uuid().brand<"BinderId">();
export type BinderId = z.infer<typeof BinderId>;

/** A bulk box the user created. */
export const BoxId = z.uuid().brand<"BoxId">();
export type BoxId = z.infer<typeof BoxId>;

/** A deck the user created. */
export const DeckId = z.uuid().brand<"DeckId">();
export type DeckId = z.infer<typeof DeckId>;

/** A section (divider) inside a box. */
export const SectionId = z.uuid().brand<"SectionId">();
export type SectionId = z.infer<typeof SectionId>;

/** An entry on the wishlist (tracer W1). */
export const WishId = z.uuid().brand<"WishId">();
export type WishId = z.infer<typeof WishId>;

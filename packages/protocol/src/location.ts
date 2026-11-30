import { z } from "zod";

/** Where a copy is (rule 9). Binders, decks, boxes and From Trade arrive with their tracers. */
export const Location = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("unfiled") }),
]);
export type Location = z.infer<typeof Location>;

import { z } from "zod";
import { ColourIdentity } from "./card-rules.ts";

/**
 * What a binder is for (tracer F1, decision mtg-i1y.54): cards of exactly
 * these colours ("U" for Blue, "UR" for blue and red, "" for colourless), or
 * cards of any two or more colours. Stored on the binder, never read from its
 * name. A scheme by set comes later.
 */
export const BinderScheme = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("colours"), identity: ColourIdentity }),
  z.strictObject({ kind: z.literal("multicolour") }),
]);
export type BinderScheme = z.infer<typeof BinderScheme>;

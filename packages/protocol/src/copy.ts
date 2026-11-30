import { z } from "zod";

export const Finish = z.enum(["nonfoil", "foil", "etched"]);
export type Finish = z.infer<typeof Finish>;

export const Condition = z.enum(["NM", "LP", "MP", "HP", "DMG"]);
export type Condition = z.infer<typeof Condition>;

/** Scryfall language codes (en, ja, de, it, ...). */
export const Language = z.string().regex(/^[a-z]{2,3}$/);
export type Language = z.infer<typeof Language>;

/** What a scan or import records about a physical copy besides its printing. */
export const CopyAttributes = z.strictObject({
  finish: Finish,
  condition: Condition,
  language: Language,
});
export type CopyAttributes = z.infer<typeof CopyAttributes>;

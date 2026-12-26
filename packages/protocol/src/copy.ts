import { z } from "zod";
import { Money } from "./money.ts";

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

/** What a copy cost when it was bought: euros only for now (decision mtg-i1y.47), never negative. */
export const PurchasePrice = Money.refine(
  (money) => money.currency === "EUR" && money.amount >= 0,
  "a purchase price is in euros and never negative",
);
export type PurchasePrice = z.infer<typeof PurchasePrice>;

/** The day a copy was bought, as an ISO date (YYYY-MM-DD). */
export const PurchaseDate = z.iso.date();
export type PurchaseDate = z.infer<typeof PurchaseDate>;

export const GradingCompany = z.enum(["PSA", "BGS", "CGC", "other"]);
export type GradingCompany = z.infer<typeof GradingCompany>;

/** A grade from 1 to 10 in steps of 0.5, the scale PSA, BGS and CGC share. */
export const Grade = z
  .number()
  .min(1)
  .max(10)
  .refine((grade) => Number.isInteger(grade * 2), "a grade goes in steps of 0.5");

/** A graded (slabbed) copy: who graded it, and the grade. */
export const Grading = z.strictObject({ company: GradingCompany, grade: Grade });
export type Grading = z.infer<typeof Grading>;

export const MAX_NOTE_LENGTH = 1000;

/** A free-text note on a copy. */
export const CopyNote = z.string().trim().min(1).max(MAX_NOTE_LENGTH);

/**
 * The rest of what the user records about a physical copy (decisions
 * mtg-i1y.47, .82): set only by `copy.edited` events, so a copy added before
 * they existed has none of them (`NO_DETAILS`).
 */
export const CopyDetails = z.strictObject({
  purchasePrice: PurchasePrice.nullable(),
  purchaseDate: PurchaseDate.nullable(),
  signed: z.boolean(),
  altered: z.boolean(),
  misprint: z.boolean(),
  grading: Grading.nullable(),
  note: CopyNote.nullable(),
});
export type CopyDetails = z.infer<typeof CopyDetails>;

/** A copy's details until the user edits them: no price, date, grade or note, no flags. */
export const NO_DETAILS: CopyDetails = Object.freeze({
  purchasePrice: null,
  purchaseDate: null,
  signed: false,
  altered: false,
  misprint: false,
  grading: null,
  note: null,
});

/** Free text naming a person or a site: who a card is lent to, where it is for sale. */
export const ShortText = z.string().trim().min(1).max(80);

/**
 * What the user marks a copy with while it stays in its place (tracer C2,
 * decisions mtg-i1y.43, .59, .88): lent to someone, for sale somewhere at an
 * asking price in euros, for trade. Who, where and the price may be left out.
 */
export const CopyMarks = z.strictObject({
  lent: z.strictObject({ to: ShortText.nullable() }).nullable(),
  forSale: z
    .strictObject({
      price: Money.refine(
        (money) => money.currency === "EUR" && money.amount >= 0,
        "an asking price is in euros and never negative",
      ).nullable(),
      where: ShortText.nullable(),
    })
    .nullable(),
  forTrade: z.boolean(),
});
export type CopyMarks = z.infer<typeof CopyMarks>;

/** A copy's marks until the user sets any. */
export const NO_MARKS: CopyMarks = Object.freeze({ lent: null, forSale: null, forTrade: false });

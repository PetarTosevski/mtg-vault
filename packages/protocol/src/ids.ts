import { z } from "zod";

/** Scryfall printing id: identifies one printing; every physical copy has one (rule 10, D6). */
export const PrintingId = z.uuid().brand<"PrintingId">();
export type PrintingId = z.infer<typeof PrintingId>;

/** Scryfall oracle id: "the same card" across printings (rule 10, D6). */
export const OracleId = z.uuid().brand<"OracleId">();
export type OracleId = z.infer<typeof OracleId>;

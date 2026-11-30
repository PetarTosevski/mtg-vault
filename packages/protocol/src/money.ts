import { z } from "zod";

/** Integer minor units plus an ISO 4217 code; never floats (rule 10, D7). */
export const Money = z.strictObject({
  amount: z.int(),
  currency: z.string().regex(/^[A-Z]{3}$/),
});
export type Money = z.infer<typeof Money>;

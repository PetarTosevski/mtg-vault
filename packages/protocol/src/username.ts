import { z } from "zod";

/**
 * The name an account shows beside what it makes public (decision
 * mtg-i1y.120): 3 to 20 letters, digits and underscores. No two accounts have
 * the same one, whatever its capitals.
 */
export const Username = z.string().regex(/^[A-Za-z0-9_]{3,20}$/);
export type Username = z.infer<typeof Username>;

import { z } from "zod";

/**
 * Build-time configuration (Expo inlines EXPO_PUBLIC_* when bundling, so each
 * variable must be read by its full name). Validated once at startup (rule 6).
 */
const Config = z.object({ convexUrl: z.url() });

export const config = Config.parse({ convexUrl: process.env.EXPO_PUBLIC_CONVEX_URL });

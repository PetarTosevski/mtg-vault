import { z } from "zod";

/**
 * Where the website is, for links to public decks (decision mtg-i1y.119):
 * build-time configuration like `config.ts`, with the real site as default.
 */
const siteUrl = z
  .url()
  .default("https://vault.dualityheart.com")
  .parse(process.env.EXPO_PUBLIC_SITE_URL);

/** The address anyone can open a public deck at: the app if it is installed, else the website. */
export const publicDeckLink = (deckId: string): string =>
  `${siteUrl.replace(/\/$/, "")}/d/${deckId}`;

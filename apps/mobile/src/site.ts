import { z } from "zod";

/**
 * Where the website is, for links to public decks and binders (decisions mtg-i1y.119, .122):
 * build-time configuration like `config.ts`, with the real site as default.
 */
const siteUrl = z
  .url()
  .default("https://vault.dualityheart.com")
  .parse(process.env.EXPO_PUBLIC_SITE_URL);

const at = (path: string) => `${siteUrl.replace(/\/$/, "")}${path}`;

/** The address anyone can open a public deck at: the app if it is installed, else the website. */
export const publicDeckLink = (deckId: string): string => at(`/d/${deckId}`);

/** The address anyone can open a public binder at. */
export const publicBinderLink = (binderId: string): string => at(`/b/${binderId}`);

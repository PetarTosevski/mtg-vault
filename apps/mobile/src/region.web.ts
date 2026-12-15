import { regionOf } from "./region-code.ts";

/**
 * The browser's region ("DE", "US"), which picks the price source (decision
 * mtg-i1y.82): the first of the user's preferred languages that names one
 * ("de" alone names none), else the locale `Intl` uses. Never asks for location.
 */
export function deviceRegion(): string | null {
  const locales = [...navigator.languages, Intl.DateTimeFormat().resolvedOptions().locale];
  for (const locale of locales) {
    const region = regionOf(locale);
    if (region !== null) return region;
  }
  return null;
}

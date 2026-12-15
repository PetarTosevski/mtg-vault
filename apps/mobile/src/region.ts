import { regionOf } from "./region-code.ts";

/**
 * The device's region ("DE", "US"), which picks the price source (decision
 * mtg-i1y.82), read from the locale Hermes reports; null when it has none.
 * Never asks for location. The phone's own region setting needs
 * expo-localization (`getLocales()[0].regionCode`), not added yet.
 */
export function deviceRegion(): string | null {
  return regionOf(Intl.DateTimeFormat().resolvedOptions().locale);
}

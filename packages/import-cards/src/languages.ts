/** The languages cards are printed in, by Scryfall's code, as files that use the codes write them. */
export const LANGUAGE_CODES: Readonly<Record<string, string>> = Object.fromEntries(
  ["en", "es", "fr", "de", "it", "pt", "ja", "ko", "ru", "zhs", "zht", "ph", "la", "he", "ar"].map(
    (code) => [code, code],
  ),
);

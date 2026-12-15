/**
 * The region of a BCP 47 locale ("de-DE" → "DE", "zh-Hant-TW" → "TW",
 * "es-419" → "419"); null when it names none ("de").
 */
export function regionOf(locale: string): string | null {
  const match = /^[a-z]{2,3}(?:-[a-z]{4})?-([a-z]{2}|\d{3})(?:-|$)/i.exec(locale);
  return match?.[1]?.toUpperCase() ?? null;
}

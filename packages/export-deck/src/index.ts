// Deck export (tracer 8g): one deck as text in a deck site's format; platform-free, the host saves the file.
import type { DeckExportFormat } from "./format.ts";
import { arenaText } from "./formats/arena.ts";
import { plainText } from "./formats/plain.ts";
import { sitesText } from "./formats/sites.ts";

export { deckCardLines, type DeckCardLine, type DeckEntry } from "./cards.ts";
export { deckFileName, type DeckExportFormat } from "./format.ts";

/** The formats a deck can be exported as, in the order the app offers them. */
export const DECK_EXPORT_FORMATS: readonly DeckExportFormat[] = [plainText, sitesText, arenaText];

import type { DeckExportFormat } from "../format.ts";
import { mergeBy, text } from "../format.ts";

/*
 * MTG Arena's deck import text. Sections, each a title line and its cards,
 * a blank line between them: "Commander" (Brawl's commander slot) before
 * "Deck", which every list has; a card line starts with its count
 * ("[qty] [name] ([set]) [collectors number]", set and number optional).
 * Sources: https://gist.github.com/georgestephanis/f09859213064246ee3fc647fa0238876
 * ("four possible sections, that appear in the following sequence:
 * Commander, Companion, Deck, Sideboard"; "If a line begins with an integer,
 * it's a card"); https://manabox.app/guides/decks/import-export/ (the
 * format "used by MTG Arena", set code and number optional). Wizards' own
 * article (https://mtgarena-support.wizards.com/hc/en-us/articles/360049857771)
 * refuses automated reads.
 * Lines carry names only: the vault's printings are paper printings, whose
 * set codes Arena may not have, so Arena picks its own printing. Printings
 * of one card add up; missing cards of a list deck are listed like the
 * others.
 */
export const arenaText: DeckExportFormat = {
  id: "arena",
  label: "Arena",
  fileStem: "arena",
  mediaType: "text/plain",
  write(lines) {
    const merged = mergeBy(lines, (line) => JSON.stringify([line.part, line.name]));
    const card = (line: (typeof merged)[number]) => `${line.count} ${line.name}`;
    // An Oathbreaker's signature spell starts beside it, as commanders do.
    const commanders = merged.filter(({ part }) => part === "commander" || part === "signature");
    const deck = merged.filter((line) => line.part === "main").map(card);
    const side = merged.filter((line) => line.part === "side").map(card);
    return text([
      ...(commanders.length === 0 ? [] : ["Commander", ...commanders.map(card), ""]),
      ...["Deck", ...deck],
      ...(side.length === 0 ? [] : ["", "Sideboard", ...side]),
    ]);
  },
};

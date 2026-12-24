import type { DeckExportFormat } from "../format.ts";
import { mergeBy, text } from "../format.ts";

/*
 * A plain deck list: "4 Lightning Bolt", one card per line, by name only
 * (printings of one card add up). Most deck sites and apps read it
 * (ManaBox's guide, https://manabox.app/guides/decks/import-export/:
 * "4 Tarmogoyf", set and number optional). A deck with a commander starts
 * with it under "// Commander", then "// Deck": comment headings as ManaBox
 * writes them (cards kept beside the deck end it, under "// Sideboard"), which readers that do not know them skip as comments.
 * Missing cards of a list deck are listed like the others: the text is the
 * deck as planned.
 */
export const plainText: DeckExportFormat = {
  id: "text",
  label: "Text",
  fileStem: "text",
  mediaType: "text/plain",
  write(lines) {
    const merged = mergeBy(lines, (line) => JSON.stringify([line.part, line.name]));
    const card = (line: (typeof merged)[number]) => `${line.count} ${line.name}`;
    // An Oathbreaker's signature spell starts beside it, as commanders do.
    const commanders = merged.filter(({ part }) => part === "commander" || part === "signature");
    const deck = merged.filter((line) => line.part === "main");
    const side = merged.filter((line) => line.part === "side");
    if (commanders.length === 0 && side.length === 0) return text(deck.map(card));
    return text([
      ...(commanders.length === 0 ? [] : ["// Commander", ...commanders.map(card), ""]),
      ...["// Deck", ...deck.map(card)],
      ...(side.length === 0 ? [] : ["", "// Sideboard", ...side.map(card)]),
    ]);
  },
};

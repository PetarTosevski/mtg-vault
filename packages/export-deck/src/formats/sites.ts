import type { DeckPart } from "@mtg/protocol";
import type { DeckExportFormat } from "../format.ts";
import { text } from "../format.ts";

/*
 * The deck list Moxfield and Archidekt both import: "1x Sol Ring (cmm) 410",
 * the count with an "x", the name, the printing's set code in parentheses
 * and its collector number. This is Archidekt's own text export, which marks
 * the commander with its category tag "[Commander{top}]" ({top}: shown at
 * the top of the deck); Moxfield reads the same quantity, "(SET) number"
 * spelling (its help, copied at
 * https://gist.github.com/Jerakin/24be913c6106546136c45d1d028f9af9:
 * "1 Cardname (SET) *F* *A* number"). Archidekt's spelling, as its exports
 * show and the importers that read them document:
 * - https://github.com/thenotoriousJeremy/bindarr/blob/HEAD/shared/decklist.mjs ("1x Pyroblast (ice) 213 [Sideboard{noDeck}]", "[Commander{top}]")
 * - https://github.com/Entex/commander-brawl/blob/HEAD/src/application/src/deckImport.ts
 * - https://github.com/cramt/progress-engine/issues/113 ("{top} on any category makes that card a commander")
 * Set codes are Scryfall's, in lowercase as Archidekt writes them; both
 * sites read them in either case. Missing cards of a list deck have no
 * printing (none was chosen), so their line has only the count and name,
 * which both sites read as their default printing. No foil marker: a deck
 * list says which cards, not which finish.
 */
const TAGS: Readonly<Record<DeckPart, readonly string[]>> = {
  commander: ["[Commander{top}]"],
  signature: ["[Signature Spell]"],
  main: [],
  side: ["[Sideboard{noDeck}]"],
};

export const sitesText: DeckExportFormat = {
  id: "moxfield-archidekt",
  label: "Moxfield/Archidekt",
  fileStem: "moxfield-archidekt",
  mediaType: "text/plain",
  write: (lines) =>
    text(
      lines.map((line) =>
        [
          `${line.count}x ${line.name}`,
          ...(line.printing ? [`(${line.printing.set}) ${line.printing.collectorNumber}`] : []),
          ...TAGS[line.part],
        ].join(" "),
      ),
    ),
};

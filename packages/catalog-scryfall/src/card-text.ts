import { CardText } from "@mtg/protocol";
import type { ScryfallCard } from "@mtg/protocol";

/*
 * Reads what a search asks about a card from its Scryfall record (tracer S1b,
 * decision mtg-i1y.99): costs, colours, rules text, numbers and keywords. A
 * card whose faces carry their own has them put together.
 */

const COLOURS = "WUBRG";
/** Between the rules text of two faces or halves. */
const FACES = "\n//\n";

const present = (text: string | undefined): text is string => text !== undefined && text !== "";

export function readText(card: ScryfallCard): CardText {
  const faces = card.card_faces ?? [];
  const [front] = faces;
  const colours = new Set(card.colors ?? faces.flatMap((face) => face.colors ?? []));
  const power = card.power ?? front?.power;
  const toughness = card.toughness ?? front?.toughness;
  const loyalty = card.loyalty ?? front?.loyalty;
  const keywords = (card.keywords ?? []).filter(present);
  return CardText.parse({
    manaCost:
      card.mana_cost ??
      faces
        .map((face) => face.mana_cost)
        .filter(present)
        .join(" // "),
    colours: [...COLOURS].filter((colour) => colours.has(colour)).join(""),
    text:
      card.oracle_text ??
      faces
        .map((face) => face.oracle_text)
        .filter(present)
        .join(FACES),
    ...(power !== undefined && { power }),
    ...(toughness !== undefined && { toughness }),
    ...(loyalty !== undefined && { loyalty }),
    ...(keywords.length > 0 && { keywords }),
  });
}

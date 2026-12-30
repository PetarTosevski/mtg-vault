import { writeLegalities } from "@mtg/protocol";
import type { CardRules, CommanderAllowance, CommanderPairing, ScryfallCard } from "@mtg/protocol";

/*
 * Reads a card's deck-building facts from its Scryfall record (tracer 8b).
 * Checked against every paper card and Scryfall's `is:commander` list on
 * 2026-12-12. Rules text is only read here, never kept.
 */

const BASIC_LANDS = { types: ["Basic", "Land"] };
const any = (...cards: CommanderAllowance["cards"]): CommanderAllowance => ({
  cards,
  colours: "any",
});

/**
 * The Rulebreaker commanders legal in Commander, by oracle id. Their wording
 * is too free to parse; `unknownRulebreaker` reports new ones.
 */
const RULEBREAKERS: Readonly<Record<string, Pick<CardRules, "anyDeckSize" | "allows">>> = {
  // Maular, the Next Evolution
  "214f4e0a-eba7-4a08-86b2-d490d6ae1048": {
    allows: [any({ types: ["Creature"], minManaValue: 7 }, BASIC_LANDS)],
  },
  // Grizzlegom, Hurloon Hero
  "3f5db55a-8bae-4e97-86bd-f2a2dacf07a4": { allows: [any({ types: ["Land"] })] },
  // Tolabow, Loch Rascal
  "56d71eda-4037-45fb-9e98-1725147af6fc": {
    allows: [
      { cards: [{ types: ["Instant"] }, { types: ["Sorcery"] }], colours: "one-more" },
      any(BASIC_LANDS),
    ],
  },
  // Whtz, the Bibliophile
  "73ba7ed0-0f08-4ba4-9f51-42c48f1b62ea": { anyDeckSize: true },
  // Valko Indorian
  "8023d419-8fd2-4b92-b6ea-f25fd67e6410": { allows: [any({ types: ["Phyrexian"] }, BASIC_LANDS)] },
  // The Everforger
  "b8354ac6-5285-43dd-9ba5-93064def2e96": {
    allows: [any({ types: ["Artifact", "Creature"] }, { types: ["Equipment"] }, BASIC_LANDS)],
  },
  // The Unluckiest Planeswalker
  "c7ea2ce7-f684-44a2-94b2-d4aa7353f6fc": { allows: [any({ types: ["Aura"] }, BASIC_LANDS)] },
  // Seluma, Light of Aysen
  "dbbf6379-01b4-400d-a277-5887e6be1d0f": { allows: [any({ types: ["Angel"] }, BASIC_LANDS)] },
};

/** Grist, the Hunger Tide: a creature everywhere but on the battlefield, so it can be a commander. */
const GRIST = "0efb0d7e-dea0-4817-a243-15066e9ef333";

const NUMBERS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** A card's rules; a "Partner with" names its partner until `resolvePartners` knows every card. */
export interface ReadRules {
  rules: CardRules;
  partnerName: string | null;
}

export function readRules(card: ScryfallCard, oracleId: string): ReadRules {
  const front = card.card_faces?.[0];
  const typeLine =
    (card.layout === "split" ? card.type_line : (front?.type_line ?? card.type_line)) ?? "";
  const text = card.oracle_text ?? front?.oracle_text ?? "";
  const types = typeLine.split(/\s+/);
  const has = (type: string) => types.includes(type);
  const legendary = has("Legendary");
  const statted = (card.power ?? front?.power) !== undefined;

  const canCommand =
    text.includes("can be your commander") ||
    oracleId === GRIST ||
    (legendary && (has("Creature") || ((has("Vehicle") || has("Spacecraft")) && statted)));
  const pairings = readPairings(text, typeLine);
  const maxCopies = has("Basic") && has("Land") ? null : readCopyLimit(text);
  const breaker = RULEBREAKERS[oracleId];
  const choosesColour = /is your commander, choose a color before the game begins/.test(text);
  const allows = [
    ...(breaker?.allows ?? []),
    ...(choosesColour ? [{ cards: [{ types: [] }], colours: "one-more" as const }] : []),
  ];
  return {
    partnerName: /^Partner with ([^(\n]+?)\s*(?:\(|$)/m.exec(text)?.[1] ?? null,
    rules: {
      oracleId: oracleId as CardRules["oracleId"],
      identity: [..."WUBRG"].filter((c) => card.color_identity.includes(c)).join(""),
      typeLine,
      manaValue: card.cmc ?? front?.cmc ?? 0,
      commander: card.legalities.commander === "restricted" ? "legal" : card.legalities.commander,
      legalities: writeLegalities(card.legalities),
      ...(maxCopies === undefined ? {} : { maxCopies }),
      ...(canCommand ? { canCommand: true } : {}),
      ...(/^Companion —/m.test(text) ? { companion: true } : {}),
      ...(pairings.length > 0 ? { pairings } : {}),
      ...(breaker?.anyDeckSize ? { anyDeckSize: true } : {}),
      ...(allows.length > 0 ? { allows } : {}),
      ...(card.game_changer ? { gameChanger: true } : {}),
    },
  };
}

/** A legal commander whose Rulebreaker text is not in the table above: add it there. */
export function unknownRulebreaker(card: ScryfallCard, oracleId: string): boolean {
  return (
    card.legalities.commander === "legal" &&
    (card.oracle_text ?? "").startsWith("Rulebreaker") &&
    RULEBREAKERS[oracleId] === undefined
  );
}

/** Adds each "Partner with" pairing, now that names can be turned into oracle ids (rule 10). */
export function withPartner(read: ReadRules, idOf: ReadonlyMap<string, string>): CardRules {
  const partner = read.partnerName === null ? undefined : idOf.get(read.partnerName);
  if (partner === undefined) return read.rules;
  return {
    ...read.rules,
    pairings: [...(read.rules.pairings ?? []), { as: read.rules.oracleId, with: partner }],
  };
}

function readPairings(text: string, typeLine: string): CommanderPairing[] {
  const pairings: CommanderPairing[] = [];
  for (const line of text.split("\n")) {
    const keyword = line.replace(/\s*\(.*$/, "").trim();
    if (keyword === "Partner" || keyword.startsWith("Partner—")) {
      const group = keyword.toLowerCase();
      pairings.push({ as: group, with: group });
    } else if (keyword === "Choose a Background") {
      pairings.push({ as: "background chooser", with: "background" });
    } else if (keyword === "Doctor's companion") {
      pairings.push({ as: "doctor's companion", with: "doctor" });
    }
  }
  if (/\bLegendary\b.*\bBackground\b/.test(typeLine))
    pairings.push({ as: "background", with: "background chooser" });
  // Only a Doctor with no other creature types takes a companion.
  if (/^Legendary Creature — Time Lord Doctor$/.test(typeLine))
    pairings.push({ as: "doctor", with: "doctor's companion" });
  return pairings;
}

/** "A deck can have any number of cards named…" (null) or "up to nine cards named…" (9). */
function readCopyLimit(text: string): number | null | undefined {
  const limit = /A deck can have (any number of|up to (\w+)) cards named/.exec(text);
  if (!limit) return undefined;
  if (limit[2] === undefined) return null;
  const count = NUMBERS.indexOf(limit[2]) + 1;
  return count > 0 ? count : undefined;
}

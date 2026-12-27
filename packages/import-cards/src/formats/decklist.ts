import type { Finish, ImportPart, ImportRow } from "@mtg/protocol";
import { PLAIN_COPY, PLAIN_DETAILS, sortRow } from "../format.ts";
import type { ImportFormat, UnreadLine } from "../format.ts";

/*
 * A deck as text, the way Moxfield, Archidekt, Arena, ManaBox and most sites
 * write it: "4 Lightning Bolt", with "x" after the count, a set code and
 * number ("(2XM) 117"), a finish ("*F*") and tags after it all optional.
 * Sections start with a heading ("Sideboard", "// Commander", "SIDEBOARD:"),
 * a blank line ends the commander's (ManaBox puts no heading before the deck),
 * a line can name its own ("SB: 2 Duress", "[Commander{top}]"). Without any
 * heading, a last block of at most 15 cards after a blank line and a main
 * deck of 40 or more is the sideboard, as Magic Online's lists have it.
 */

const HEADINGS: Readonly<Record<string, ImportPart>> = {
  deck: "main",
  main: "main",
  maindeck: "main",
  mainboard: "main",
  commander: "commander",
  commanders: "commander",
  oathbreaker: "commander",
  "signature spell": "signature",
  "signature spells": "signature",
  // A companion starts the game beside the deck.
  companion: "side",
  sideboard: "side",
  maybeboard: "maybe",
  maybe: "maybe",
  considering: "maybe",
};

/** Headings that only group cards by type: the section stays the same. */
const TYPE_HEADING =
  /^(creatures?|planeswalkers?|battles?|instants?|sorcer(y|ies)|artifacts?|enchantments?|lands?|spells?|other)$/;

const partOfTag = (tag: string) => HEADINGS[tag.replace(/\{.*$/, "").trim().toLowerCase()];

/** "// Sideboard (15):" → "sideboard". */
const headingOf = (text: string) =>
  text
    .replace(/^\/\/\s*/, "")
    .replace(/\s*\(\d+\)\s*:?$/, "")
    .replace(/:$/, "")
    .trim()
    .toLowerCase();

interface CardText {
  name: string;
  set: string | null;
  collectorNumber: string | null;
  finish: Finish;
  part: ImportPart | undefined;
}

/** What follows the count: the name, then the optional printing, finish and tags. */
function readCard(text: string): CardText {
  let part: ImportPart | undefined;
  let finish: Finish = PLAIN_COPY.finish;
  const rest = text
    .replace(/\s*\^[^^]*\^/g, "")
    .replace(/\s+\[([^\]]*)\]/g, (_, tags: string) => {
      part ??= tags.split(",").map(partOfTag).find(Boolean);
      return "";
    })
    .replace(/\s+\*(F|E|A)\*/gi, (_, mark: string) => {
      if (mark.toUpperCase() === "F") finish = "foil";
      if (mark.toUpperCase() === "E") finish = "etched";
      return "";
    })
    .replace(/\s+#\S.*$/, "")
    .trim();
  const printing = /^(.+?)\s+\(([A-Za-z0-9]{2,8})\)(?:\s+(\S+))?$/.exec(rest);
  return {
    name: printing?.[1] ?? rest,
    set: printing?.[2]?.toLowerCase() ?? null,
    collectorNumber: printing?.[3] ?? null,
    finish,
    part,
  };
}

export const decklist: ImportFormat = {
  id: "decklist",
  label: "Deck list",
  // Any text can be a list of cards: this one is asked last.
  recognises: () => true,
  read(text) {
    const rows: ImportRow[] = [];
    const unread: UnreadLine[] = [];
    let part: ImportPart = "main";
    let deckName: string | null = null;
    let headed = false;
    /** How many rows were read before each blank line that follows one. */
    const breaks: number[] = [];
    text
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/)
      .forEach((raw, index) => {
        const shown = raw.trim();
        const line = index + 1;
        if (shown === "") {
          if (rows.at(-1)?.part === part && (part === "commander" || part === "signature"))
            part = "main";
          if (rows.length > (breaks.at(-1) ?? 0)) breaks.push(rows.length);
          return;
        }
        const heading = headingOf(shown);
        const section = HEADINGS[heading];
        if (section) {
          part = section;
          headed = true;
          return;
        }
        // Arena starts a list with "About" and "Name <deck>".
        const named = /^name\s+(.+)$/i.exec(shown);
        if (named && rows.length === 0) {
          deckName = named[1] ?? null;
          return;
        }
        if (heading === "about" || TYPE_HEADING.test(heading) || /^(\/\/|#)/.test(shown)) return;
        const side = /^SB:\s*/i.exec(shown);
        const counted = /^(?:(\d+)\s*x?\s+)?(.+)$/i.exec(shown.slice(side?.[0].length ?? 0));
        const card = readCard(counted?.[2] ?? "");
        if (side) headed = true;
        sortRow(
          {
            line,
            text: shown,
            count: Number(counted?.[1] ?? 1),
            name: card.name,
            printingId: null,
            set: card.set,
            collectorNumber: card.collectorNumber,
            part: card.part ?? (side ? "side" : part),
            attributes: { ...PLAIN_COPY, finish: card.finish },
            details: PLAIN_DETAILS,
          },
          rows,
          unread,
        );
      });
    return {
      kind: "deck",
      deckName,
      rows: headed ? rows : withSideboard(rows, breaks),
      unread,
    };
  },
};

const total = (rows: readonly ImportRow[]) => rows.reduce((sum, row) => sum + row.count, 0);

function withSideboard(rows: readonly ImportRow[], breaks: readonly number[]): ImportRow[] {
  const at = breaks.filter((count) => count < rows.length).at(-1) ?? 0;
  const [deck, last] = [rows.slice(0, at), rows.slice(at)];
  const isSideboard = total(deck) >= 40 && total(last) <= 15;
  return [...deck, ...last.map((row) => (isSideboard ? { ...row, part: "side" as const } : row))];
}

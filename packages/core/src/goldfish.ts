import { GOLDFISH_VERSION } from "@mtg/protocol";
import type {
  DeckId,
  GoldfishAction,
  GoldfishRecord,
  GoldfishZone,
  PrintingId,
} from "@mtg/protocol";

/*
 * Goldfish (decision mtg-i1y.117): a deck played alone on a table. No rule of
 * the game is enforced: the player moves cards and the table keeps count. The
 * table is worked out from a record (a seed and the actions so far), so the
 * same record always gives the same table, and stepping back drops an action.
 */

const HAND_SIZE = 7;

export interface GoldfishCard {
  readonly printingId: PrintingId;
  /** A commander or signature spell: it starts in the command zone. */
  readonly command: boolean;
  readonly token: boolean;
}

export interface GoldfishGame {
  /** Every card of the game by its reference; a token that left the battlefield is gone from it. */
  readonly cards: ReadonlyMap<string, GoldfishCard>;
  /** The cards of each zone; the library's top and the hand's left first, the newest last elsewhere. */
  readonly zones: Readonly<Record<GoldfishZone, readonly string[]>>;
  readonly tapped: ReadonlySet<string>;
  /** Counters on cards of the battlefield; none for a card without any. */
  readonly counters: ReadonlyMap<string, number>;
  /** "opening" until a hand is kept. */
  readonly stage: "opening" | "playing";
  readonly mulligans: number;
  /** The cards a hand kept now puts on the bottom. */
  readonly owed: number;
  /** 0 while opening, 1 from the first turn. */
  readonly turn: number;
  readonly life: number;
  /** Times a card left the command zone for the battlefield: each makes the next cost two more. */
  readonly casts: number;
  /** Tokens made so far, for the next one's reference. */
  readonly tokens: number;
  /** The shuffles' state. */
  readonly rng: number;
}

/** A new game of a deck's played cards; `seed` is any number, the host's to make up. */
export function newGoldfish(setup: {
  deckId: DeckId;
  cards: GoldfishRecord["cards"];
  seed: number;
  life: number;
  freeMulligan: boolean;
}): GoldfishRecord {
  return {
    schemaVersion: GOLDFISH_VERSION,
    ...setup,
    seed: Math.abs(Math.trunc(setup.seed)) % 0x100000000,
    actions: [],
  };
}

/** The record with one more thing done. */
export const didGoldfish = (record: GoldfishRecord, action: GoldfishAction): GoldfishRecord => ({
  ...record,
  actions: [...record.actions, action],
});

/** The record with the last thing done taken back; the same record when nothing was. */
export const undidGoldfish = (record: GoldfishRecord): GoldfishRecord =>
  record.actions.length === 0 ? record : { ...record, actions: record.actions.slice(0, -1) };

/** The table a record comes to. */
export function playGoldfish(record: GoldfishRecord): GoldfishGame {
  const cards = new Map<string, GoldfishCard>();
  const command: string[] = [];
  const deck: string[] = [];
  record.cards.forEach((card, index) => {
    const ref = `c${index}`;
    cards.set(ref, { ...card, token: false });
    (card.command ? command : deck).push(ref);
  });
  const shuffled = shuffle(deck, record.seed);
  const start: GoldfishGame = {
    cards,
    zones: {
      library: shuffled.cards.slice(HAND_SIZE),
      hand: shuffled.cards.slice(0, HAND_SIZE),
      battlefield: [],
      graveyard: [],
      exile: [],
      command,
    },
    tapped: new Set(),
    counters: new Map(),
    stage: "opening",
    mulligans: 0,
    owed: 0,
    turn: 0,
    life: record.life,
    casts: 0,
    tokens: 0,
    rng: shuffled.rng,
  };
  return record.actions.reduce((game, action) => apply(game, action, record.freeMulligan), start);
}

/** How many cards a kept hand puts on the bottom after this many mulligans. */
export const goldfishOwed = (mulligans: number, freeMulligan: boolean): number =>
  Math.min(HAND_SIZE, Math.max(0, mulligans - (freeMulligan ? 1 : 0)));

function apply(game: GoldfishGame, action: GoldfishAction, freeMulligan: boolean): GoldfishGame {
  switch (action.type) {
    case "mulligan": {
      if (game.stage !== "opening") return game;
      const all = shuffle([...game.zones.hand, ...game.zones.library], game.rng);
      const mulligans = game.mulligans + 1;
      return {
        ...game,
        zones: {
          ...game.zones,
          hand: all.cards.slice(0, HAND_SIZE),
          library: all.cards.slice(HAND_SIZE),
        },
        mulligans,
        owed: goldfishOwed(mulligans, freeMulligan),
        rng: all.rng,
      };
    }
    case "keep": {
      if (game.stage !== "opening") return game;
      const bottom = [...new Set(action.bottom)].filter((ref) => game.zones.hand.includes(ref));
      if (bottom.length !== game.owed) return game;
      return {
        ...game,
        zones: {
          ...game.zones,
          hand: game.zones.hand.filter((ref) => !bottom.includes(ref)),
          library: [...game.zones.library, ...bottom],
        },
        stage: "playing",
        owed: 0,
        turn: 1,
      };
    }
    case "draw":
      return drawn(game);
    case "turn":
      if (game.stage !== "playing") return game;
      return drawn({ ...game, tapped: new Set(), turn: game.turn + 1 });
    case "move":
      return moved(game, action.card, action.to, action.at ?? "top");
    case "tap": {
      if (!game.zones.battlefield.includes(action.card)) return game;
      const tapped = new Set(game.tapped);
      if (!tapped.delete(action.card)) tapped.add(action.card);
      return { ...game, tapped };
    }
    case "shuffle": {
      const library = shuffle(game.zones.library, game.rng);
      return { ...game, zones: { ...game.zones, library: library.cards }, rng: library.rng };
    }
    case "token": {
      const ref = `t${game.tokens}`;
      const cards = new Map(game.cards);
      cards.set(ref, { printingId: action.printingId, command: false, token: true });
      return {
        ...game,
        cards,
        zones: { ...game.zones, battlefield: [...game.zones.battlefield, ref] },
        tokens: game.tokens + 1,
      };
    }
    case "life":
      return { ...game, life: game.life + action.by };
    case "counter": {
      if (!game.zones.battlefield.includes(action.card)) return game;
      const counters = new Map(game.counters);
      const count = Math.max(0, (counters.get(action.card) ?? 0) + action.by);
      if (count === 0) counters.delete(action.card);
      else counters.set(action.card, count);
      return { ...game, counters };
    }
  }
}

function drawn(game: GoldfishGame): GoldfishGame {
  const [top, ...library] = game.zones.library;
  if (top === undefined) return game;
  return { ...game, zones: { ...game.zones, library, hand: [...game.zones.hand, top] } };
}

/** The zone a card is in; undefined for a card that is not in the game. */
export function goldfishZoneOf(game: GoldfishGame, ref: string): GoldfishZone | undefined {
  const zones = Object.keys(game.zones) as GoldfishZone[];
  return zones.find((zone) => game.zones[zone].includes(ref));
}

function moved(
  game: GoldfishGame,
  ref: string,
  to: GoldfishZone,
  at: "top" | "bottom",
): GoldfishGame {
  const from = goldfishZoneOf(game, ref);
  const card = game.cards.get(ref);
  if (from === undefined || !card) return game;
  // Within the library a move puts the card on top or on the bottom; elsewhere it changes nothing.
  if (from === to && to !== "library") return game;
  const zones = { ...game.zones, [from]: game.zones[from].filter((other) => other !== ref) };
  const tapped = new Set(game.tapped);
  const counters = new Map(game.counters);
  if (from === "battlefield") {
    tapped.delete(ref);
    counters.delete(ref);
  }
  // A token exists on the battlefield only.
  if (card.token && to !== "battlefield") {
    const cards = new Map(game.cards);
    cards.delete(ref);
    return { ...game, cards, zones, tapped, counters };
  }
  zones[to] = to === "library" && at === "top" ? [ref, ...zones[to]] : [...zones[to], ref];
  const cast = from === "command" && to === "battlefield" ? 1 : 0;
  return { ...game, zones, tapped, counters, casts: game.casts + cast };
}

/** mulberry32: small, fast, and the same everywhere, which a stored game needs. */
function next(state: number): { value: number; state: number } {
  const moved = (state + 0x6d2b79f5) >>> 0;
  let t = moved;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: ((t ^ (t >>> 14)) >>> 0) / 0x100000000, state: moved };
}

/** Fisher-Yates over a copy. */
function shuffle<T>(cards: readonly T[], rng: number): { cards: T[]; rng: number } {
  const out = [...cards];
  let state = rng;
  for (let i = out.length - 1; i > 0; i--) {
    const roll = next(state);
    state = roll.state;
    const j = Math.floor(roll.value * (i + 1));
    const held = out[i] as T;
    out[i] = out[j] as T;
    out[j] = held;
  }
  return { cards: out, rng: state };
}

export interface OpeningOdds {
  readonly games: number;
  /** How many of the games opened with 0, 1, … 7 lands in hand. */
  readonly landsInHand: readonly number[];
  readonly averageLands: number;
  /**
   * For turn 1, 2, …: the share of games (0 to 1) with a land to play on that
   * turn and every turn before it, drawing a card each turn, the first included.
   */
  readonly onCurve: readonly number[];
}

/**
 * Deals many opening hands of a library (`lands` says which cards are lands)
 * and counts: no mulligans taken, nothing played but a land a turn.
 */
export function openingOdds(
  lands: readonly boolean[],
  seed: number,
  games = 1000,
  turns = 6,
): OpeningOdds {
  const landsInHand = Array.from({ length: HAND_SIZE + 1 }, () => 0);
  const onCurve = Array.from({ length: turns }, () => 0);
  let rng = Math.abs(Math.trunc(seed)) % 0x100000000;
  let total = 0;
  for (let game = 0; game < games; game++) {
    const dealt = shuffle(lands, rng);
    rng = dealt.rng;
    let seen = dealt.cards.slice(0, HAND_SIZE).filter(Boolean).length;
    landsInHand[seen] = (landsInHand[seen] ?? 0) + 1;
    total += seen;
    for (let turn = 1; turn <= turns; turn++) {
      if (dealt.cards[HAND_SIZE + turn - 1]) seen += 1;
      if (seen < turn) break;
      onCurve[turn - 1] = (onCurve[turn - 1] ?? 0) + 1;
    }
  }
  return {
    games,
    landsInHand,
    averageLands: games === 0 ? 0 : total / games,
    onCurve: onCurve.map((count) => (games === 0 ? 0 : count / games)),
  };
}

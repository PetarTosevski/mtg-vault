import { CardRules, CardText, GoldfishRecord } from "@mtg/protocol";
import type { DeckId, GoldfishAction, PrintingId } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { castAction, goldfishMana, manaAction } from "./goldfish-mana.ts";
import type { CardFacts } from "./goldfish-mana.ts";
import { didGoldfish, newGoldfish, playGoldfish } from "./goldfish.ts";

const KINDS = {
  commander: ["Legendary Creature — Goblin", "{1}{R}", ""],
  island: ["Basic Land — Island", "", "({T}: Add {U}.)"],
  mountain: ["Basic Land — Mountain", "", "({T}: Add {R}.)"],
  pain: ["Land", "", "{T}: Add {U} or {R}. This land deals 1 damage to you."],
  slow: ["Land", "", "This land enters tapped.\n{T}: Add {U} or {R}."],
  elf: ["Creature — Elf", "{G}", "{T}: Add {G}."],
  signet: ["Artifact", "{2}", "{1}, {T}: Add {U}{R}."],
  treasure: ["Artifact", "", "{T}, Sacrifice this token: Add one mana of any color."],
  cradle: ["Land", "", "{T}: Add {G} for each creature you control."],
  bolt: ["Instant", "{R}", "Deal 3 damage to any target."],
  blaze: ["Sorcery", "{X}{R}", "Deal X damage to any target."],
  split: ["Instant // Instant", "{1}{U} // {R}", "Draw.\n//\nBurn."],
  adventure: ["Creature — Giant", "{2}{R} // {1}{R}", "\n//\nStomp. (Then exile this card.)"],
  sides: ["Creature — God", "{1}{G} // {4}{U}", "Trample\n//\nDraw."],
  spelland: ["Instant", "{1}{U}", "Draw.\n//\nThis land enters tapped.\n{T}: Add {U}."],
  odd: ["Creature — Bear", "{L}", ""],
  unknown: null,
} as const;
type Kind = keyof typeof KINDS;
const names = Object.keys(KINDS) as Kind[];
const idOf = (kind: Kind) =>
  `00000000-0000-4000-8000-${String(names.indexOf(kind)).padStart(12, "0")}` as PrintingId;
const factsOf = (id: PrintingId): CardFacts => {
  const kind = KINDS[names.find((name) => idOf(name) === id) ?? "unknown"];
  if (!kind) return { rules: undefined, text: undefined };
  const [typeLine, manaCost, text] = kind;
  return {
    rules: CardRules.parse({
      oracleId: id,
      identity: "R",
      typeLine,
      manaValue: 0,
      commander: "legal",
      legalities: "lllllll",
    }),
    text: CardText.parse({ manaCost, colours: "", text }),
  };
};

/** A game with these on the battlefield since an earlier turn and the rest in hand; c0 commands. */
function table(
  field: readonly Kind[],
  hand: readonly Kind[],
  more: readonly GoldfishAction[] = [],
) {
  const kinds: Kind[] = ["commander", ...field, ...hand];
  const ref = (n: number) => `c${n}`;
  const actions: GoldfishAction[] = [
    { type: "keep", bottom: [] },
    ...kinds.slice(1).map((_, n) => ({
      type: "move" as const,
      card: ref(n + 1),
      to: n < field.length ? ("battlefield" as const) : ("hand" as const),
    })),
    { type: "turn" },
    ...more,
  ];
  const record = actions.reduce(
    didGoldfish,
    newGoldfish({
      deckId: "11111111-1111-4111-8111-111111111111" as DeckId,
      cards: kinds.map((kind, n) => ({ printingId: idOf(kind), command: n === 0 })),
      seed: 1,
      life: 20,
      freeMulligan: false,
    }),
  );
  const at = (next = record) => {
    const game = playGoldfish(next);
    return { record: next, game, mana: goldfishMana(game, factsOf) };
  };
  return {
    ...at(),
    then: (...done: GoldfishAction[]) => at(done.reduce(didGoldfish, record)),
    /** The ref of the first card of a kind. */
    ref: (kind: Kind) => ref(kinds.indexOf(kind)),
  };
}
const floating = (game: ReturnType<typeof playGoldfish>) =>
  game.pool.map(({ mana }) => mana).join("");

describe("casting a card (decision mtg-i1y.123)", () => {
  it("taps for it, spends the mana, and a creature stays while a spell goes to the graveyard", () => {
    const at = table(["mountain", "island"], ["bolt"]);
    const bolt = at.ref("bolt");
    const [play] = at.mana.playsOf(bolt);
    const payment = at.mana.payFor(bolt, play!)!;
    expect(payment.makes.map(({ card }) => card)).toEqual([at.ref("mountain")]);
    const { game, record } = at.then(castAction(bolt, play!, payment));
    expect(game.zones.graveyard).toEqual([bolt]);
    expect([...game.tapped]).toEqual([at.ref("mountain")]);
    expect(game.pool).toEqual([]);
    expect(GoldfishRecord.parse(record)).toEqual(record);
  });

  it("counts the commander's tax, and cannot pay for what there is no mana for", () => {
    const at = table(["mountain", "mountain"], []);
    const [play] = at.mana.playsOf("c0");
    const cast = castAction("c0", play!, at.mana.payFor("c0", play!)!);
    const back = at.then(cast, { type: "move", card: "c0", to: "command" }, { type: "turn" });
    expect(back.mana.taxOf("c0")).toBe(2);
    expect(back.mana.payFor("c0", play!)).toBeNull();
    expect(at.mana.taxOf(at.ref("mountain"))).toBe(0);
  });

  it("pays life and gives up a Treasure for it, and what is left over floats", () => {
    const at = table(["pain", "treasure"], ["sides"]);
    const card = at.ref("sides");
    const [play] = at.mana.playsOf(card);
    const payment = at.mana.payFor(card, play!)!;
    const { game } = at.then(castAction(card, play!, { ...payment, life: 2 }));
    expect(game.life).toBe(17);
    expect(game.zones.graveyard).toEqual([at.ref("treasure")]);
    expect(game.zones.battlefield).toContain(card);
  });

  it("does nothing when the mana is not there, or the card tapped for it is tapped already", () => {
    const at = table(["mountain"], ["bolt"]);
    const bolt = at.ref("bolt");
    const makes = [{ card: at.ref("mountain"), adds: "R" }];
    const cast = { type: "cast", card: bolt, to: "graveyard", makes, spends: "U" } as const;
    expect(at.then(cast).game).toEqual(at.game);
    expect(at.then({ ...cast, spends: "R", makes: [...makes, ...makes] }).game).toEqual(at.game);
    expect(at.then({ ...cast, card: "c99" }).game).toEqual(at.game);
  });

  it("gives each way to play a card: its halves, its X, and the land behind it", () => {
    const hand = [
      "blaze",
      "split",
      "adventure",
      "sides",
      "spelland",
      "slow",
      "odd",
      "unknown",
    ] as const;
    const at = table(["mountain", "mountain", "mountain"], hand);
    const plays = (kind: Kind) =>
      at.mana.playsOf(at.ref(kind)).map(({ cost, to, tapped }) => [cost, to, tapped]);
    expect(at.mana.mostX(at.ref("blaze"), at.mana.playsOf(at.ref("blaze"))[0]!)).toBe(2);
    expect(plays("split")).toEqual([
      ["{1}{U}", "graveyard", false],
      ["{R}", "graveyard", false],
    ]);
    expect(plays("adventure")[1]).toEqual(["{1}{R}", "exile", false]);
    expect(plays("sides")[1]).toEqual(["{4}{U}", "battlefield", false]);
    expect(plays("spelland")[1]).toEqual([null, "battlefield", true]);
    expect(plays("slow")).toEqual([[null, "battlefield", true]]);
    expect(at.mana.payFor(at.ref("slow"), at.mana.playsOf(at.ref("slow"))[0]!)?.makes).toEqual([]);
    expect(at.mana.payFor(at.ref("odd"), at.mana.playsOf(at.ref("odd"))[0]!)).toBeNull();
    expect(plays("unknown")).toEqual([]);
    expect(at.mana.playsOf("c99")).toEqual([]);
  });
});

describe("mana tapped by hand", () => {
  it("floats until it is spent, and a press takes it back with the life it cost", () => {
    const at = table(["pain"], []);
    const pain = at.ref("pain");
    const tap = manaAction(at.game, pain, at.mana.waysOf(pain)[0]!)!;
    const made = at.then(tap);
    expect(floating(made.game)).toBe("U");
    expect(made.game.life).toBe(19);
    expect(made.mana.waysOf(pain)).toEqual([]);
    for (const back of [{ type: "tap", card: pain }, { type: "untap-mana" }] as const) {
      const { game } = at.then(tap, back);
      expect([floating(game), game.life, game.tapped.size]).toEqual(["", 20, 0]);
    }
  });

  it("cannot be taken back once some of it is spent", () => {
    const at = table(["mountain"], []);
    const tap = { type: "mana", card: at.ref("mountain"), adds: "RR" } as const;
    const { game } = at.then(tap, { type: "float", mana: "R", by: -1 }, { type: "untap-mana" });
    expect(floating(game)).toBe("R");
    expect(game.tapped.size).toBe(1);
  });

  it("is lost when the phase or the turn changes, and the land stays tapped till the turn", () => {
    const at = table(["mountain"], []);
    const tap = { type: "mana", card: at.ref("mountain"), adds: "R" } as const;
    const combat = at.then(tap, { type: "phase" });
    expect([combat.game.phase, floating(combat.game), combat.game.tapped.size]).toEqual([
      "combat",
      "",
      1,
    ]);
    const last = at.then({ type: "phase" }, { type: "phase" }, tap, { type: "phase" });
    expect([last.game.phase, floating(last.game)]).toEqual(["second", "R"]);
    const next = at.then({ type: "phase" }, tap, { type: "turn" });
    expect([next.game.phase, floating(next.game), next.game.tapped.size]).toEqual(["main", "", 0]);
  });

  it("is added and taken by hand, for what the text does not say plainly", () => {
    const at = table(["cradle", "mountain"], []);
    expect(at.mana.unread(at.ref("cradle"))).toBe(true);
    expect(at.mana.unread(at.ref("mountain"))).toBe(false);
    const add = { type: "float", mana: "G", by: 1 } as const;
    expect(floating(at.then(add, add, { ...add, by: -1 }).game)).toBe("G");
    expect(at.then({ ...add, by: -1 }).game).toEqual(at.game);
  });

  it("pays a Signet from the pool, which a press does not take back", () => {
    const at = table(["signet", "mountain"], []);
    const signet = at.ref("signet");
    const way = at.mana.waysOf(signet)[0]!;
    expect(manaAction(at.game, signet, way)).toBeNull();
    const tap = { type: "mana", card: at.ref("mountain"), adds: "R" } as const;
    const paid = at.then(tap);
    const { game } = at.then(tap, manaAction(paid.game, signet, way)!);
    expect(floating(game)).toBe("UR");
    expect(game.floated.size).toBe(0);
    expect(at.then({ type: "mana", card: signet, adds: "UR", spends: "U" }).game).toEqual(at.game);
  });

  it("is not made by a creature that came this turn", () => {
    const at = table(["elf"], []);
    const elf = at.ref("elf");
    expect(at.mana.waysOf(elf)).toHaveLength(1);
    const again = at.then(
      { type: "move", card: elf, to: "hand" },
      { type: "move", card: elf, to: "battlefield" },
    );
    expect(again.mana.waysOf(elf)).toEqual([]);
  });

  it("goes with everything untapped, and a land can come tapped", () => {
    const at = table(["mountain"], ["slow"]);
    const slow = at.ref("slow");
    const come = { type: "move", card: slow, to: "battlefield", tapped: true } as const;
    expect([...at.then(come).game.tapped]).toEqual([slow]);
    expect(at.then(come, { type: "untap" }).game.tapped.size).toBe(0);
  });
});

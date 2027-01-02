import { PublicDeck } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { api } from "../convex/_generated/api";
import { makeTest, signedInAs } from "./setup";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const envelope = (n: number) => ({ schemaVersion: 1, id: id(n), at: "2027-01-02T12:00:00.000Z" });
const deckId = id(500);
const inDeck = { kind: "deck", deckId, part: "main" } as const;
const copy = (n: number, finish: string, to: object) => ({
  ...envelope(n),
  type: "copy.added",
  copyId: id(100 + n),
  printingId: id(900),
  attributes: { finish, condition: "LP", language: "en" },
  to,
});
const shared = (n: number, isPublic: boolean, deck = deckId) => ({
  ...envelope(n),
  type: "deck.shared",
  deckId: deck,
  public: isPublic,
});
const events = [
  { ...envelope(1), type: "deck.created", deckId, name: "Goblins", format: "commander" },
  { ...envelope(2), type: "deck.described", deckId, description: "Many goblins." },
  { ...envelope(3), type: "deck.roles-set", deckId, roles: ["Tokens"] },
  copy(4, "nonfoil", inDeck),
  copy(5, "nonfoil", inDeck),
  copy(6, "foil", inDeck),
  copy(7, "nonfoil", { kind: "unfiled" }),
];

describe("public decks (decision mtg-i1y.119)", () => {
  it("shows a public deck to anyone, and a private, deleted or unknown one to no one", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    await as.mutation(api.events.push, { events });
    // No account asks: private until its owner says otherwise.
    expect(await t.query(api.publicDecks.get, { deckId })).toBeNull();
    await as.mutation(api.events.push, { events: [shared(10, true)] });

    const seen = await t.query(api.publicDecks.get, { deckId });
    const deck = PublicDeck.parse(JSON.parse(seen!));
    expect(deck).toMatchObject({
      name: "Goblins",
      format: "commander",
      description: "Many goblins.",
      roles: ["Tokens"],
    });
    // Its own cards only, by printing and finish: the unfiled copy is not there.
    expect(deck.cards).toEqual([
      { printingId: id(900), finish: "nonfoil", part: "main", count: 2 },
      { printingId: id(900), finish: "foil", part: "main", count: 1 },
    ]);
    // Nothing of a copy but that, and nothing of its owner.
    expect(seen).not.toMatch(/LP|condition|owner|copyId/);

    expect(await t.query(api.publicDecks.get, { deckId: id(501) })).toBeNull();
    expect(await t.query(api.publicDecks.get, { deckId: "not an id" })).toBeNull();
    await as.mutation(api.events.push, { events: [shared(11, false)] });
    expect(await t.query(api.publicDecks.get, { deckId })).toBeNull();
  });

  it("is not replaced by another account's deck of the same id", async () => {
    const t = makeTest();
    const owner = await signedInAs(t);
    await owner.as.mutation(api.events.push, { events: [...events, shared(10, true)] });
    const other = await signedInAs(t);
    const theirs = {
      ...envelope(20),
      type: "deck.created",
      deckId,
      name: "Fake",
      format: "modern",
    };
    await other.as.mutation(api.events.push, { events: [theirs, shared(21, true)] });
    const seen = PublicDeck.parse(JSON.parse((await t.query(api.publicDecks.get, { deckId }))!));
    expect(seen.name).toBe("Goblins");
  });

  it("names its owner by the username they chose, and by nothing else (decision mtg-i1y.120)", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    await as.mutation(api.events.push, { events: [...events, shared(10, true)] });
    const seen = async () =>
      PublicDeck.parse(JSON.parse((await t.query(api.publicDecks.get, { deckId }))!));
    expect((await seen()).by).toBeNull();
    await as.mutation(api.users.setUsername, { username: " Azula_99 " });
    expect(await as.query(api.users.me, {})).toMatchObject({ username: "Azula_99" });
    expect((await seen()).by).toBe("Azula_99");

    // Not a name, and a name someone has, whatever its capitals.
    const code = (error: unknown) => (error as { data?: { code?: string } }).data?.code;
    for (const bad of ["ab", "has space", "way_too_long_for_a_username", "né"])
      await expect(as.mutation(api.users.setUsername, { username: bad })).rejects.toSatisfy(
        (error) => code(error) === "USERNAME_INVALID",
      );
    const other = await signedInAs(t);
    await expect(
      other.as.mutation(api.users.setUsername, { username: "azula_99" }),
    ).rejects.toSatisfy((error) => code(error) === "USERNAME_TAKEN");
    // Its holder may change its capitals, or take another; the old one is then free.
    await as.mutation(api.users.setUsername, { username: "AZULA_99" });
    await as.mutation(api.users.setUsername, { username: "Zuko" });
    await other.as.mutation(api.users.setUsername, { username: "azula_99" });
    expect((await seen()).by).toBe("Zuko");
    await expect(t.mutation(api.users.setUsername, { username: "Nobody" })).rejects.toSatisfy(
      (error) => code(error) === "NOT_SIGNED_IN",
    );
  });

  it("passes on the highlights its owner picked", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    const picked = {
      ...envelope(12),
      type: "deck.highlights-set",
      deckId,
      cards: [id(901), id(902)],
    };
    await as.mutation(api.events.push, { events: [...events, shared(10, true), picked] });
    const seen = PublicDeck.parse(JSON.parse((await t.query(api.publicDecks.get, { deckId }))!));
    expect(seen.highlights).toEqual([id(901), id(902)]);
    const five = { ...picked, ...envelope(13), cards: [1, 2, 3, 4, 5].map((n) => id(910 + n)) };
    await expect(as.mutation(api.events.push, { events: [five] })).rejects.toThrow();
  });

  it("passes on the roles its owner corrected, and says nothing of roles when there are none", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    await as.mutation(api.events.push, { events: [...events, shared(10, true)] });
    const seen = async () =>
      PublicDeck.parse(JSON.parse((await t.query(api.publicDecks.get, { deckId }))!));
    // An app from before corrected roles refuses a field it does not know.
    expect(await seen()).not.toHaveProperty("cardRoles");
    const role = (n: number, to: string | null) => ({
      ...envelope(n),
      type: "deck.card-role-set",
      deckId,
      oracleId: id(901),
      role: to,
    });
    await as.mutation(api.events.push, { events: [role(14, "ramp"), role(15, "plan")] });
    expect((await seen()).cardRoles).toEqual([{ oracleId: id(901), role: "plan" }]);
    await as.mutation(api.events.push, { events: [role(16, null)] });
    expect(await seen()).not.toHaveProperty("cardRoles");
  });

  it("tells the card list's version without an account", async () => {
    expect(await makeTest().query(api.catalog.current, {})).toBeNull();
  });
});

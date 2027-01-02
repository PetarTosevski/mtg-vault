import { PublicBinder } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { api } from "../convex/_generated/api";
import { makeTest, signedInAs } from "./setup";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const envelope = (n: number) => ({ schemaVersion: 1, id: id(n), at: "2027-01-02T12:00:00.000Z" });
const binderId = id(500);
const pocket = (page: number, column = 1, binder = binderId) => ({
  kind: "binder",
  binderId: binder,
  page,
  row: 1,
  column,
});
const binder = (n: number, which = binderId, name = "Rares") => ({
  ...envelope(n),
  type: "binder.created",
  binderId: which,
  name,
});
const copy = (n: number, to: object) => ({
  ...envelope(n),
  type: "copy.added",
  copyId: id(100 + n),
  printingId: id(900),
  attributes: { finish: "foil", condition: "LP", language: "ja" },
  to,
});
const shared = (n: number, isPublic: boolean) => ({
  ...envelope(n),
  type: "binder.shared",
  binderId,
  public: isPublic,
});
const card = { printingId: id(900), finish: "foil", condition: "LP", language: "ja", row: 1 };

describe("public binders (decision mtg-i1y.122)", () => {
  it("shows a public binder's own cards to anyone, and a private or unknown one to no one", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    await as.mutation(api.events.push, {
      events: [
        binder(1),
        binder(2, id(501), "Mine"),
        copy(3, pocket(10)),
        copy(4, pocket(2, 3)),
        copy(5, pocket(1, 1, id(501))),
        copy(6, { kind: "unfiled" }),
        copy(7, pocket(3)),
        {
          ...envelope(8),
          type: "copy.edited",
          copyId: id(104),
          changes: { note: "secret", purchasePrice: { amount: 500, currency: "EUR" } },
        },
        {
          ...envelope(9),
          type: "copy.removed",
          copyId: id(107),
          from: pocket(3),
          removal: { kind: "lost-or-damaged" },
        },
      ],
    });
    expect(await t.query(api.publicBinders.get, { binderId })).toBeNull();
    await as.mutation(api.events.push, { events: [shared(10, true)] });
    await as.mutation(api.users.setUsername, { username: "Azula_99" });

    const seen = await t.query(api.publicBinders.get, { binderId });
    expect(PublicBinder.parse(JSON.parse(seen!))).toEqual({
      schemaVersion: 1,
      id: binderId,
      name: "Rares",
      by: "Azula_99",
      cards: [
        { ...card, page: 2, column: 3 },
        { ...card, page: 10, column: 1 },
      ],
      more: false,
    });
    expect(seen).not.toMatch(/secret|500,|owner|copyId/);

    // A change to the binder later keeps it public; a move out takes the card off the page.
    await as.mutation(api.events.push, {
      events: [
        { ...envelope(11), type: "binder.marked", binderId, forTrade: true },
        {
          ...envelope(12),
          type: "copy.moved",
          copyId: id(103),
          from: pocket(10),
          to: { kind: "unfiled" },
        },
      ],
    });
    const after = PublicBinder.parse(
      JSON.parse((await t.query(api.publicBinders.get, { binderId }))!),
    );
    expect(after.cards).toEqual([{ ...card, page: 2, column: 3 }]);

    expect(await t.query(api.publicBinders.get, { binderId: id(501) })).toBeNull();
    expect(await t.query(api.publicBinders.get, { binderId: "not an id" })).toBeNull();
    await as.mutation(api.events.push, { events: [shared(13, false)] });
    expect(await t.query(api.publicBinders.get, { binderId })).toBeNull();
  });

  it("is not replaced by another account's binder of the same id", async () => {
    const t = makeTest();
    const owner = await signedInAs(t);
    await owner.as.mutation(api.events.push, { events: [binder(1), shared(2, true)] });
    const other = await signedInAs(t);
    await other.as.mutation(api.events.push, {
      events: [binder(20, binderId, "Fake"), shared(21, true)],
    });
    const seen = await t.query(api.publicBinders.get, { binderId });
    expect(PublicBinder.parse(JSON.parse(seen!)).name).toBe("Rares");
  });
});

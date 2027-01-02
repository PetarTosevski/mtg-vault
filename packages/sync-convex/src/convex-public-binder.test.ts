import { describe, expect, it } from "vitest";
import { loadPublicBinder } from "./convex-public-binder.ts";

const binderId = "00000000-0000-4000-8000-000000000500";
const binder = { schemaVersion: 1, id: binderId, name: "Rares", by: null, cards: [], more: false };
const answering = (answer: string | null) => ({ query: () => Promise.resolve(answer) });

describe("loading a public binder (decision mtg-i1y.122)", () => {
  it("passes on a binder the server sent, and refuses anything else with a code", async () => {
    expect(await loadPublicBinder(answering(JSON.stringify(binder)), binderId)).toEqual(binder);
    await expect(loadPublicBinder(answering(null), binderId)).rejects.toMatchObject({
      code: "PUBLIC_BINDER_NOT_FOUND",
    });
    for (const wrong of ["not json", JSON.stringify({ ...binder, paid: 5 })])
      await expect(loadPublicBinder(answering(wrong), binderId)).rejects.toMatchObject({
        code: "PUBLIC_BINDER_NOT_REACHED",
      });
  });
});

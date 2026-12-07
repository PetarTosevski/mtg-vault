import { isVaultError } from "@mtg/core";
import { describeSyncTransportContract } from "@mtg/core/testing";
import { makeTest, signedInAs } from "@mtg/backend/testing";
import { describe, expect, it } from "vitest";
import { ConvexSyncTransport } from "./convex-sync-transport.ts";

// The shared contract, against the real backend functions running in-process.
describeSyncTransportContract("ConvexSyncTransport", async () => {
  const t = makeTest();
  const mine = await signedInAs(t);
  const theirs = await signedInAs(t);
  return { mine: new ConvexSyncTransport(mine.as), theirs: new ConvexSyncTransport(theirs.as) };
});

describe("ConvexSyncTransport", () => {
  it("reports a signed-out caller as SIGNED_OUT", async () => {
    const transport = new ConvexSyncTransport(makeTest());
    await expect(transport.pull(null, 10)).rejects.toSatisfy((e) => isVaultError(e, "SIGNED_OUT"));
  });

  it("reports an event the server refuses as EVENT_REJECTED", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    // A caller that bypasses the client-side parse, as a buggy or older client might.
    const transport = new ConvexSyncTransport({
      mutation: (fn) => as.mutation(fn, { events: [{ type: "copy.lost" }] }),
      query: (fn, args) => as.query(fn, args),
    });
    await expect(transport.push([])).rejects.toSatisfy((e) => isVaultError(e, "EVENT_REJECTED"));
  });

  it("refuses a refusal code it does not know, rather than passing it on (rule 6)", async () => {
    const transport = new ConvexSyncTransport({
      mutation: () =>
        Promise.resolve({
          stored: 0,
          refused: [{ eventId: "00000000-0000-4000-8000-000000000001", code: "SIGNED_OUT" }],
        }),
      query: () => Promise.resolve({ events: [], last: null }),
    });
    await expect(transport.push([])).rejects.toThrow();
  });
});

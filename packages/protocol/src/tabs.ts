import { z } from "zod";
import { VaultEvent } from "./events.ts";

/**
 * Messages between browser tabs of the app (decision mtg-i1y.64). One tab owns
 * the database; the others send it requests. Every message is parsed on receipt
 * (rule 6), because any page of the same origin can post on the channel.
 */
const TabId = z.string().min(1);
const RequestId = z.string().min(1);

/** A follower asks the owner to run a store operation. */
const TabRequest = z.strictObject({
  kind: z.literal("request"),
  id: RequestId,
  from: TabId,
  op: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("append"), events: z.array(VaultEvent) }),
    z.strictObject({ type: z.literal("readAll") }),
    z.strictObject({ type: z.literal("pendingChanges") }),
    z.strictObject({ type: z.literal("erase") }),
  ]),
});

/** The owner's answer to one request, addressed to the tab that sent it. */
const TabResponse = z.strictObject({
  kind: z.literal("response"),
  id: RequestId,
  to: TabId,
  result: z.discriminatedUnion("ok", [
    z.strictObject({
      ok: z.literal(true),
      events: z.array(VaultEvent).optional(),
      count: z.number().int().nonnegative().optional(),
    }),
    z.strictObject({ ok: z.literal(false), message: z.string() }),
  ]),
});

/** A tab just became the owner: followers resend whatever is still unanswered. */
const TabOwnerReady = z.strictObject({ kind: z.literal("owner-ready"), from: TabId });

/** The log changed because of `origin`; every other tab refreshes. */
const TabAppended = z.strictObject({ kind: z.literal("appended"), origin: TabId });

/** Changes the server refused, told by the tab that runs sync: every tab shows them (mtg-e3t.12). */
const TabRefused = z.strictObject({
  kind: z.literal("refused"),
  changes: z.array(z.strictObject({ event: VaultEvent, code: z.string().min(1) })).min(1),
});

export const TabMessage = z.discriminatedUnion("kind", [
  TabRequest,
  TabResponse,
  TabOwnerReady,
  TabAppended,
  TabRefused,
]);
export type TabMessage = z.infer<typeof TabMessage>;

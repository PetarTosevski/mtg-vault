import { VaultError, isCollectionErrorCode } from "@mtg/core";
import type { CollectionErrorCode, PullPage, Refusal, SyncTransport } from "@mtg/core";
import { api } from "@mtg/backend/api";
import { EventId, VaultEvent } from "@mtg/protocol";
import { ConvexError } from "convex/values";
import { z } from "zod";

/**
 * The two backend calls the transport makes. The app passes its Convex client;
 * tests pass convex-test signed in as an account. Kept to the concrete
 * functions so any caller with matching `query` / `mutation` fits.
 */
export interface ConvexCaller {
  mutation(
    fn: typeof api.events.push,
    args: { events: unknown[] },
  ): Promise<{ stored: number; refused: { eventId: string; code: string }[] }>;
  query(
    fn: typeof api.events.pull,
    args: { after: number | null; limit: number },
  ): Promise<{ events: string[]; last: number | null }>;
}

const ServerError = z.object({ code: z.string() });

/** What the server answers a push with (rule 6: parsed like any server response). */
const PushAnswer = z.object({
  refused: z.array(
    z.object({
      eventId: EventId,
      code: z.custom<CollectionErrorCode>(
        (code) => typeof code === "string" && isCollectionErrorCode(code),
      ),
    }),
  ),
});

/** The backend's error codes as the app's (rule 5); anything else (network, bugs) passes through. */
function translate(error: unknown): unknown {
  if (!(error instanceof ConvexError)) return error;
  const parsed = ServerError.safeParse(error.data);
  if (!parsed.success) return error;
  switch (parsed.data.code) {
    case "NOT_SIGNED_IN":
      return new VaultError("SIGNED_OUT");
    case "EVENT_INVALID":
    case "TOO_MANY_EVENTS":
      return new VaultError("EVENT_REJECTED");
    default:
      return error;
  }
}

async function call<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw translate(error);
  }
}

/**
 * `SyncTransport` over the Convex backend (`packages/backend/convex/events.ts`).
 * The cursor is the account's event number as a string. Everything pulled is
 * parsed with the protocol schema before it reaches the device (rule 6).
 * Passes `describeSyncTransportContract`.
 */
export class ConvexSyncTransport implements SyncTransport {
  readonly #convex: ConvexCaller;

  constructor(convex: ConvexCaller) {
    this.#convex = convex;
  }

  async push(events: readonly VaultEvent[]): Promise<Refusal[]> {
    const parsed = events.map((event) => VaultEvent.parse(event));
    const answer = await call(() => this.#convex.mutation(api.events.push, { events: parsed }));
    return PushAnswer.parse(answer).refused.map(({ eventId, code }) => ({ id: eventId, code }));
  }

  async pull(cursor: string | null, limit: number): Promise<PullPage> {
    const after = cursor === null ? null : Number(cursor);
    const page = await call(() => this.#convex.query(api.events.pull, { after, limit }));
    return {
      events: page.events.map((body) => VaultEvent.parse(JSON.parse(body))),
      cursor: page.last === null ? null : String(page.last),
    };
  }
}

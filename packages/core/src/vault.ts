import { CopyId, EventId, VaultEvent } from "@mtg/protocol";
import type { CopyAttributes, Location, PrintingId } from "@mtg/protocol";
import { applyEvent, replay, sameLocation } from "./collection.ts";
import type { CollectionState, CopyState } from "./collection.ts";
import { VaultError } from "./errors.ts";
import type { CardCatalog, Clock, EventStore, IdGenerator } from "./ports.ts";

export interface VaultDeps {
  store: EventStore;
  catalog: CardCatalog;
  clock: Clock;
  ids: IdGenerator;
}

export interface AddCopyIntent {
  printingId: PrintingId;
  attributes: CopyAttributes;
  /** Defaults to Unfiled (decision: Unfiled is the default destination). */
  to?: Location;
}

/** The collection: turns intents into events and answers "where is it" (A2). */
export class Vault {
  readonly #deps: VaultDeps;
  #state: CollectionState;

  private constructor(deps: VaultDeps, state: CollectionState) {
    this.#deps = deps;
    this.#state = state;
  }

  /** Loads the log from the store and rebuilds the projection. */
  static async open(deps: VaultDeps): Promise<Vault> {
    return new Vault(deps, replay(await deps.store.readAll()));
  }

  async addCopy(intent: AddCopyIntent): Promise<CopyId> {
    const printing = await this.#deps.catalog.getPrinting(intent.printingId);
    if (!printing) throw new VaultError("PRINTING_UNKNOWN");
    const copyId = CopyId.parse(this.#deps.ids.next());
    const event = VaultEvent.parse({
      schemaVersion: 1,
      id: EventId.parse(this.#deps.ids.next()),
      at: this.#deps.clock.now(),
      type: "copy.added",
      copyId,
      printingId: printing.id,
      attributes: intent.attributes,
      to: intent.to ?? { kind: "unfiled" },
    });
    await this.#commit(event);
    return copyId;
  }

  whereIs(copyId: CopyId): Location {
    const copy = this.#state.copies.get(copyId);
    if (!copy) throw new VaultError("COPY_NOT_FOUND");
    return copy.location;
  }

  copiesAt(location: Location): CopyState[] {
    return [...this.#state.copies.values()].filter((copy) => sameLocation(copy.location, location));
  }

  /** Validates against the projection first, so a rejected event is never stored (D5). */
  async #commit(event: VaultEvent): Promise<void> {
    const next = applyEvent(this.#state, event);
    await this.#deps.store.append([event]);
    this.#state = next;
  }
}

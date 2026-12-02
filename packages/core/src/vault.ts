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
  /** Commands and refreshes run one at a time, so a refresh never drops a local write. */
  #queue: Promise<unknown> = Promise.resolve();

  private constructor(deps: VaultDeps, state: CollectionState) {
    this.#deps = deps;
    this.#state = state;
  }

  /** Loads the log from the store and rebuilds the projection. */
  static async open(deps: VaultDeps): Promise<Vault> {
    return new Vault(deps, replay(await deps.store.readAll()));
  }

  /**
   * Rebuilds the projection from the store, picking up events another writer
   * appended (another browser tab now, sync later).
   */
  refresh(): Promise<void> {
    return this.#serial(async () => {
      this.#state = replay(await this.#deps.store.readAll());
    });
  }

  addCopy(intent: AddCopyIntent): Promise<CopyId> {
    return this.#serial(() => this.#addCopy(intent));
  }

  async #addCopy(intent: AddCopyIntent): Promise<CopyId> {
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

  #serial<T>(task: () => Promise<T>): Promise<T> {
    const run = this.#queue.then(task);
    // The queue moves on whether or not this task failed; the caller still sees the failure.
    this.#queue = run.catch(() => undefined);
    return run;
  }

  /** Validates against the projection first, so a rejected event is never stored (D5). */
  async #commit(event: VaultEvent): Promise<void> {
    const next = applyEvent(this.#state, event);
    await this.#deps.store.append([event]);
    this.#state = next;
  }
}

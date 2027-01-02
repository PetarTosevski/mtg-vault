import {
  BinderId,
  BoxId,
  CopyChanges,
  CopyId,
  DeckId,
  EventId,
  MAX_WISH_COUNT,
  NO_DETAILS,
  SectionId,
  VaultEvent,
  WishId,
} from "@mtg/protocol";
import type {
  BinderPocket,
  Bracket,
  CardRole,
  PlaceScheme,
  CopyAttributes,
  CopyDetails,
  CopyMarks,
  DeckFace,
  DeckFormat,
  DeckKind,
  DeckLine,
  DeckPart,
  Intake,
  IntakeDestination,
  Location,
  OracleId,
  PriceMarket,
  PrintingId,
  Removal,
  WishDetails,
} from "@mtg/protocol";
import { applyAll, inFormat, isFree, pocketKey, replay, sameLocation } from "./collection.ts";
import type {
  BinderState,
  BoxState,
  CollectionState,
  CopyState,
  DeckState,
  SkippedEvent,
  WishState,
} from "./collection.ts";
import { sameScheme } from "./place-schemes.ts";
import { copyHistory } from "./copy-history.ts";
import type { CopyStep } from "./copy-history.ts";
import { DEFAULT_DESTINATIONS, pocketsAfterLast, sameDestination } from "./destinations.ts";
import { VaultError } from "./errors.ts";
import { planReturns } from "./take-apart.ts";
import type { Return, TakeApartChoice } from "./take-apart.ts";
import { hasPart } from "./decks.ts";
import { fillList, isFullyBuilt } from "./deck-list.ts";
import { byPriority } from "./wishes.ts";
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
  /**
   * Defaults to Unfiled (decision: Unfiled is the default destination). A
   * binder without a pocket: after its last filled one.
   */
  to?: Location | IntakeDestination;
}

/** A card received in a trade: which printing, and the copy's details. */
export interface ReceivedCard {
  printingId: PrintingId;
  attributes: CopyAttributes;
}

/** A copy to fetch for a deck, and the part of the deck it goes in (tracer 8d). */
export interface Pull {
  readonly copyId: CopyId;
  readonly part: DeckPart;
}

/** A copy to add from an imported file, with the details the file gives (tracer I2). */
export interface ImportedCopy {
  readonly printingId: PrintingId;
  readonly attributes: CopyAttributes;
  readonly details?: Partial<CopyDetails>;
}

/** An imported deck (tracer I2, decision mtg-i1y.86): a new one, or more cards for one. */
export interface DeckImport {
  readonly into:
    DeckId | { readonly name: string; readonly format: DeckFormat; readonly deckKind: DeckKind };
  /** One entry per card. */
  readonly cards: readonly {
    readonly part: DeckPart;
    readonly printingId: PrintingId;
    /** A new copy, one the user owns (it moves into the deck), or null: only listed. */
    readonly copy: { readonly add: ImportedCopy } | { readonly take: CopyId } | null;
  }[];
}

/** A wish as the user makes it: by default any printing, one copy, normal priority, any condition. */
export type WishIntent = { readonly printingId: PrintingId } & Partial<WishDetails>;

/** A card the camera read (tracers P3 and P4). */
export interface ScannedCard {
  readonly printingId: PrintingId;
  readonly attributes: CopyAttributes;
  /** Where it goes, when it is not for a deck that wished for it. */
  readonly to: IntakeDestination;
  /** The wish it fills, and the deck it is then for; null for a wish without one. */
  readonly fills?: { readonly wishId: WishId; readonly deckId: DeckId | null };
}

/** A card added by scanning, as `undoScan` needs it. */
export interface Scan {
  readonly copyId: CopyId;
  /** The wish it filled, as it was before. */
  readonly filled: WishState | null;
}

/** Where one copy goes when its deck is taken apart (tracer 8e). */
export interface CopyDestination {
  readonly copyId: CopyId;
  readonly to: Location;
}

const PLAIN_WISH: WishDetails = {
  target: { kind: "rule", rule: "any" },
  count: 1,
  priority: "normal",
  minCondition: null,
  decks: [],
};

/** The colour sections a box can be created with (decision mtg-i1y.71), in divider order. */
export const COLOUR_SECTIONS = [
  "White",
  "Blue",
  "Black",
  "Red",
  "Green",
  "Colourless",
  "Multicolour",
] as const;

/** The collection: turns intents into events and answers "where is it" (A2). */
export class Vault {
  readonly #deps: VaultDeps;
  #state: CollectionState;
  #skipped: SkippedEvent[];
  /** Commands and refreshes run one at a time, so a refresh never drops a local write. */
  #queue: Promise<unknown> = Promise.resolve();

  private constructor(deps: VaultDeps, rebuilt: ReturnType<typeof replay>) {
    this.#deps = deps;
    this.#state = rebuilt.state;
    this.#skipped = rebuilt.skipped;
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
      const rebuilt = replay(await this.#deps.store.readAll());
      this.#state = rebuilt.state;
      this.#skipped = rebuilt.skipped;
    });
  }

  addCopy(intent: AddCopyIntent): Promise<CopyId> {
    return this.#serial(() => this.#addCopy(intent));
  }

  async #addCopy(intent: AddCopyIntent): Promise<CopyId> {
    const printing = await this.#deps.catalog.getPrinting(intent.printingId);
    if (!printing) throw new VaultError("PRINTING_UNKNOWN");
    const copyId = CopyId.parse(this.#deps.ids.next());
    const [to] = this.#placesFor(intent.to ?? { kind: "unfiled" }, 1);
    const event = VaultEvent.parse({
      ...this.#envelope(),
      type: "copy.added",
      copyId,
      printingId: printing.id,
      attributes: intent.attributes,
      to,
    });
    await this.#commit(event);
    return copyId;
  }

  /**
   * Adds a scanned card (tracer P4, mtg-i1y.42): into the deck that wished for
   * it, in the part its list misses it in, or else at `to`. The wish it fills
   * counts one fewer, and leaves the wishlist with its last. All of it or none.
   */
  addScanned({ printingId, attributes, to, fills }: ScannedCard): Promise<Scan> {
    return this.#serial(async () => {
      const filled = fills ? (this.#state.wishes.get(fills.wishId) ?? null) : null;
      if (fills && (!filled || filled.removed)) throw new VaultError("WISH_UNKNOWN");
      const place = fills?.deckId
        ? await this.#missingFrom(fills.deckId, printingId)
        : this.#placesFor(to, 1)[0]!;
      const events = await this.#added({ printingId, attributes }, place);
      if (filled) {
        const wishId = filled.id;
        events.push(
          filled.count > 1
            ? {
                ...this.#envelope(),
                type: "wish.changed",
                wishId,
                changes: { count: filled.count - 1 },
              }
            : { ...this.#envelope(), type: "wish.removed", wishId },
        );
      }
      const [added] = events;
      if (added?.type !== "copy.added") throw new Error("a scan starts by adding its copy");
      await this.#commitAll(events);
      return { copyId: added.copyId, filled };
    });
  }

  /** The part of a deck that misses this printing's card, by its list; its cards when none says so. */
  async #missingFrom(deckId: DeckId, printingId: PrintingId): Promise<Location> {
    const deck = this.#state.decks.get(deckId);
    const copies = this.copiesInDeck(deckId);
    const cards = new Map<PrintingId, OracleId>();
    for (const id of [printingId, ...copies.map((copy) => copy.printingId)]) {
      const printing = await this.#deps.catalog.getPrinting(id);
      if (printing) cards.set(id, printing.oracleId);
    }
    const oracleId = cards.get(printingId);
    const line =
      deck &&
      fillList(deck, copies, (id) => cards.get(id)).lines.find(
        (one) => one.oracleId === oracleId && one.missing + one.proxied > 0,
      );
    return { kind: "deck", deckId, part: line?.part ?? "main" };
  }

  /**
   * Takes back a scan: the copy leaves as added by mistake, from wherever it
   * is now, and the wish it filled is as it was. A wish that left the wishlist
   * comes back as a new one, as its id is never used again.
   */
  undoScan({ copyId, filled }: Scan): Promise<void> {
    return this.#serial(async () => {
      const from = this.whereIs(copyId);
      const removal = { kind: "mistake" } as const;
      const events: VaultEvent[] = [
        { ...this.#envelope(), type: "copy.removed", copyId, from, removal },
      ];
      const now = filled && this.#state.wishes.get(filled.id);
      if (filled && now && !now.removed) {
        const changes = { count: Math.min(now.count + 1, MAX_WISH_COUNT) };
        if (changes.count !== now.count)
          events.push({ ...this.#envelope(), type: "wish.changed", wishId: now.id, changes });
      } else if (filled) {
        const { oracleId, target, priority, minCondition, decks } = filled;
        events.push({
          ...this.#envelope(),
          type: "wish.added",
          wishId: WishId.parse(this.#deps.ids.next()),
          wish: { oracleId, target, priority, minCondition, decks, count: 1 },
        });
      }
      await this.#commitAll(events);
    });
  }

  /** Adds every card of an imported file at `to`, or none (tracer I2). */
  importCopies(copies: readonly ImportedCopy[], to: Location | IntakeDestination): Promise<void> {
    return this.#serial(async () => {
      const events: VaultEvent[] = [];
      const places = this.#placesFor(to, copies.length);
      for (const [i, place] of places.entries()) {
        const copy = copies[i];
        if (copy) events.push(...(await this.#added(copy, place)));
      }
      await this.#commitAll(events);
    });
  }

  /**
   * Imports a deck, all of it or none (tracer I2): a list deck lists every
   * card; new copies are added in the deck and owned ones move there.
   */
  importDeck({ into, cards }: DeckImport): Promise<DeckId> {
    return this.#serial(async () => {
      const events: VaultEvent[] = [];
      const deckId = typeof into === "string" ? into : DeckId.parse(this.#deps.ids.next());
      if (typeof into !== "string") {
        const { name, format, deckKind } = into;
        events.push({ ...this.#envelope(), type: "deck.created", deckId, name, format, deckKind });
      }
      const deckKind =
        typeof into === "string" ? this.#state.decks.get(into)?.deckKind : into.deckKind;
      for (const { part, printingId, copy } of cards) {
        const to: Location = { kind: "deck", deckId, part };
        if (deckKind === "list") {
          const printing = await this.#deps.catalog.getPrinting(printingId);
          if (!printing) throw new VaultError("PRINTING_UNKNOWN");
          const { oracleId } = printing;
          events.push({ ...this.#envelope(), type: "deck.line.added", deckId, oracleId, part });
        }
        if (copy && "add" in copy) events.push(...(await this.#added(copy.add, to)));
        if (copy && "take" in copy) {
          const copyId = copy.take;
          const from = this.whereIs(copyId);
          events.push({ ...this.#envelope(), type: "copy.moved", copyId, from, to });
        }
      }
      await this.#commitAll(events);
      return deckId;
    });
  }

  /** The events that add an imported copy: with details, a second one records them. */
  async #added(copy: ImportedCopy, to: Location): Promise<VaultEvent[]> {
    const { printingId, attributes, details = {} } = copy;
    if (!(await this.#deps.catalog.getPrinting(printingId)))
      throw new VaultError("PRINTING_UNKNOWN");
    const copyId = CopyId.parse(this.#deps.ids.next());
    const added: VaultEvent = {
      ...this.#envelope(),
      type: "copy.added",
      copyId,
      printingId,
      attributes,
      to,
    };
    const changes = Object.fromEntries(
      Object.entries(details).filter(([field, value]) => value !== NO_DETAILS[field as "note"]),
    );
    return Object.keys(changes).length === 0
      ? [added]
      : [added, { ...this.#envelope(), type: "copy.edited", copyId, changes }];
  }

  /** A binder, with what it is for when the user chose a scheme (tracer F1). */
  createBinder(name: string, scheme: PlaceScheme | null = null): Promise<BinderId> {
    return this.#serial(async () => {
      const binderId = BinderId.parse(this.#deps.ids.next());
      const created = { ...this.#envelope(), type: "binder.created", binderId, name } as const;
      if (scheme === null) await this.#commit(created);
      else
        await this.#commitAll([
          created,
          { ...this.#envelope(), type: "binder.scheme-set", binderId, scheme },
        ]);
      return binderId;
    });
  }

  /** Says what a binder is for, or with null that it has no scheme (tracer F1). */
  setBinderScheme(binderId: BinderId, scheme: PlaceScheme | null): Promise<void> {
    return this.#serial(async () => {
      const binder = this.#state.binders.get(binderId);
      if (binder && sameScheme(binder.scheme, scheme)) return;
      await this.#commit({ ...this.#envelope(), type: "binder.scheme-set", binderId, scheme });
    });
  }

  /** Says what a box is for, or with null that it has no scheme (tracer F2). */
  setBoxScheme(boxId: BoxId, scheme: PlaceScheme | null): Promise<void> {
    return this.#serial(async () => {
      const box = this.#state.boxes.get(boxId);
      if (box && sameScheme(box.scheme, scheme)) return;
      await this.#commit({ ...this.#envelope(), type: "box.scheme-set", boxId, scheme });
    });
  }

  /**
   * A box with its sections (dividers) in order, none for a box without
   * sections, and what it is for when the user chose a scheme (tracer F2).
   */
  createBox(
    name: string,
    sectionNames: readonly string[],
    scheme: PlaceScheme | null = null,
  ): Promise<BoxId> {
    return this.#serial(async () => {
      const boxId = BoxId.parse(this.#deps.ids.next());
      const sections = sectionNames.map((sectionName) => ({
        id: SectionId.parse(this.#deps.ids.next()),
        name: sectionName,
      }));
      const created = { ...this.#envelope(), type: "box.created", boxId, name, sections } as const;
      if (scheme === null) await this.#commit(created);
      else
        await this.#commitAll([
          created,
          { ...this.#envelope(), type: "box.scheme-set", boxId, scheme },
        ]);
      return boxId;
    });
  }

  /**
   * A deck in a format (mtg-i1y.28): built (a place for real copies) or a
   * list (cards by oracle id, filled by real copies or missing, tracer 8c).
   */
  createDeck(name: string, format: DeckFormat, deckKind: DeckKind = "built"): Promise<DeckId> {
    return this.#serial(async () => {
      const deckId = DeckId.parse(this.#deps.ids.next());
      await this.#commit({
        ...this.#envelope(),
        type: "deck.created",
        deckId,
        name,
        format,
        // Built decks are written as before list decks existed.
        ...(deckKind === "list" ? { deckKind } : {}),
      });
      return deckId;
    });
  }

  /** Lists one more of the printing's card (by its oracle id) on a list deck (tracer 8c). */
  listCard(deckId: DeckId, printingId: PrintingId, part: DeckPart = "main"): Promise<void> {
    return this.#serial(async () => {
      const printing = await this.#deps.catalog.getPrinting(printingId);
      if (!printing) throw new VaultError("PRINTING_UNKNOWN");
      await this.#commit({
        ...this.#envelope(),
        type: "deck.line.added",
        deckId,
        oracleId: printing.oracleId,
        part,
      });
    });
  }

  /** Puts a proxy of a card in a deck (tracer C3): it counts as a card there, not as one you own. */
  addProxy(deckId: DeckId, oracleId: OracleId, part: DeckPart = "main"): Promise<void> {
    return this.#serial(() => this.#commit(this.#proxy("added", deckId, { oracleId, part })));
  }

  removeProxy(deckId: DeckId, oracleId: OracleId, part: DeckPart): Promise<void> {
    return this.#serial(() => this.#commit(this.#proxy("removed", deckId, { oracleId, part })));
  }

  #proxy(
    what: "added" | "removed",
    deckId: DeckId,
    { oracleId, part }: Pick<DeckLine, "oracleId" | "part">,
  ): VaultEvent {
    return { ...this.#envelope(), type: `deck.proxy.${what}`, deckId, oracleId, part };
  }

  /**
   * Lists one fewer of a card on a list deck; real copies in the deck stay
   * (tracer 8c). A proxy left with no card on the list to stand in for goes too.
   */
  unlistCard(deckId: DeckId, oracleId: OracleId, part: DeckPart): Promise<void> {
    return this.#serial(async () => {
      const deck = this.#state.decks.get(deckId);
      const countIn = (lines: readonly DeckLine[] = []) =>
        lines.find((line) => line.oracleId === oracleId && line.part === part)?.count ?? 0;
      const surplus = countIn(deck?.proxies) >= countIn(deck?.lines) && countIn(deck?.proxies) > 0;
      await this.#commitAll([
        { ...this.#envelope(), type: "deck.line.removed", deckId, oracleId, part },
        ...(surplus ? [this.#proxy("removed", deckId, { oracleId, part })] : []),
      ]);
    });
  }

  /**
   * Moves a copy from where this device sees it. A taken pocket throws
   * POCKET_TAKEN: the caller can offer `swapCopies` with `occupantOf(to)`.
   */
  moveCopy(copyId: CopyId, to: Location): Promise<void> {
    return this.#serial(async () => {
      const from = this.whereIs(copyId);
      await this.#commit({ ...this.#envelope(), type: "copy.moved", copyId, from, to });
    });
  }

  /**
   * Moves the copies fetched for a deck into it (tracer 8d, decision
   * mtg-i1y.83), one move each, all or none. A copy already there stays, so
   * confirming twice does nothing more.
   */
  pullInto(deckId: DeckId, pulls: readonly Pull[]): Promise<void> {
    return this.#serial(async () => {
      const moves = pulls.map(({ copyId, part }) => ({
        copyId,
        from: this.whereIs(copyId),
        to: { kind: "deck", deckId, part } as const,
      }));
      await this.#commitAll(
        moves
          .filter(({ from, to }) => !sameLocation(from, to))
          .map((move) => ({ ...this.#envelope(), type: "copy.moved" as const, ...move })),
      );
    });
  }

  /**
   * Files waiting cards in the places given (tracer B1, decision
   * mtg-i1y.125), one move each, all or none: in a binder in the pockets after
   * its last filled one. A card no longer in Unfiled stays where it is now, so
   * pressing twice does nothing more. Returns where each card went.
   */
  fillPlace(
    cards: readonly { readonly copyId: CopyId; readonly to: IntakeDestination }[],
  ): Promise<readonly CopyDestination[]> {
    return this.#serial(async () => {
      const waiting = cards.filter(({ copyId }) => this.#isAt(copyId, { kind: "unfiled" }));
      const pockets = new Map<BinderId, Location[]>();
      for (const { to } of waiting)
        if (to.kind === "binder" && !pockets.has(to.binderId))
          pockets.set(to.binderId, this.#placesFor(to, waiting.length));
      const placed = waiting.map(({ copyId, to }) => {
        const [place] =
          to.kind === "binder"
            ? (pockets.get(to.binderId)?.splice(0, 1) ?? [])
            : this.#placesFor(to, 1);
        if (!place) throw new Error("a place always has room for one more");
        return { copyId, to: place };
      });
      await this.#commitAll(
        placed.map((move) => ({
          ...this.#envelope(),
          type: "copy.moved" as const,
          from: { kind: "unfiled" } as const,
          ...move,
        })),
      );
      return placed;
    });
  }

  /** Takes a filling back: the cards still where it put them return to Unfiled. */
  undoFill(placed: readonly CopyDestination[]): Promise<void> {
    return this.#serial(async () => {
      await this.#commitAll(
        placed
          .filter(({ copyId, to }) => this.#isAt(copyId, to))
          .map(({ copyId, to: from }) => ({
            ...this.#envelope(),
            type: "copy.moved" as const,
            copyId,
            from,
            to: { kind: "unfiled" } as const,
          })),
      );
    });
  }

  /** The copy is owned and in exactly this place. */
  #isAt(copyId: CopyId, place: Location): boolean {
    const copy = this.#state.copies.get(copyId);
    return !!copy && !copy.gone && sameLocation(copy.location, place);
  }

  /**
   * Where a copy taken out of its deck goes (mtg-e3t.74): the place it came
   * from, or Unfiled when it has none to go back to, because it came from
   * nowhere else, its place is gone or another card has it now.
   */
  homeOf(copyId: CopyId): Location {
    const unfiled: Location = { kind: "unfiled" };
    const home = this.#state.copies.get(copyId)?.cameFrom;
    if (!home || !isFree(this.#state, home)) return unfiled;
    // A deck's slot takes any number of cards, but it is another card's now.
    const slot = home.kind === "deck" && (home.part === "commander" || home.part === "signature");
    return slot && this.copiesAt(home).length > 0 ? unfiled : home;
  }

  /** Takes a copy out of its deck, back to where it came from (`homeOf`). Returns where it went. */
  takeOut(copyId: CopyId): Promise<Location> {
    return this.#serial(async () => {
      const from = this.whereIs(copyId);
      if (from.kind !== "deck") throw new VaultError("COPY_NOT_THERE");
      const to = this.homeOf(copyId);
      await this.#commit({ ...this.#envelope(), type: "copy.moved", copyId, from, to });
      return to;
    });
  }

  /**
   * Another copy takes a copy's place in a deck; the one it replaces goes back
   * where it came from, as one taken out does (mtg-i1y.83, mtg-e3t.74). COPY_NOT_THERE when that one is no longer in a deck.
   */
  replaceInDeck(copyId: CopyId, by: CopyId): Promise<void> {
    return this.#serial(async () => {
      const place = this.whereIs(copyId);
      if (place.kind !== "deck") throw new VaultError("COPY_NOT_THERE");
      if (copyId === by) throw new VaultError("SAME_PLACE");
      const type = "copy.moved" as const;
      await this.#commitAll([
        { ...this.#envelope(), type, copyId, from: place, to: this.homeOf(copyId) },
        { ...this.#envelope(), type, copyId: by, from: this.whereIs(by), to: place },
      ]);
    });
  }

  /** The deck's face: the printing's card, with its picture; null for none (tracer 8h). */
  chooseFace(deckId: DeckId, printingId: PrintingId | null): Promise<void> {
    return this.#serial(async () => {
      let face: DeckFace | null = null;
      if (printingId !== null) {
        const printing = await this.#deps.catalog.getPrinting(printingId);
        if (!printing) throw new VaultError("PRINTING_UNKNOWN");
        face = { oracleId: printing.oracleId, printingId };
      }
      await this.#commit({ ...this.#envelope(), type: "deck.face-chosen", deckId, face });
    });
  }

  /**
   * Links a token to a deck (tracer F6, decision mtg-1fb): the deck lists it,
   * with its art. It is no copy, so the same token can be on many decks.
   */
  linkToken(deckId: DeckId, printingId: PrintingId): Promise<void> {
    return this.#serial(async () => {
      if (!(await this.#deps.catalog.getPrinting(printingId)))
        throw new VaultError("PRINTING_UNKNOWN");
      await this.#commit({ ...this.#envelope(), type: "deck.token.linked", deckId, printingId });
    });
  }

  /** Takes a token off a deck's list. */
  unlinkToken(deckId: DeckId, printingId: PrintingId): Promise<void> {
    return this.#serial(() =>
      this.#commit({ ...this.#envelope(), type: "deck.token.unlinked", deckId, printingId }),
    );
  }

  /** Sets the Commander bracket a deck aims for (tracer G4); null for no aim. */
  targetBracket(deckId: DeckId, bracket: Bracket | null): Promise<void> {
    return this.#serial(() =>
      this.#commit({ ...this.#envelope(), type: "deck.bracket.targeted", deckId, bracket }),
    );
  }

  /**
   * Writes what a deck is about and what it does (decision mtg-i1y.119); an
   * empty description or no roles takes them away. Only what changed is
   * recorded, and nothing when neither did.
   */
  describeDeck(deckId: DeckId, description: string, roles: readonly string[]): Promise<void> {
    return this.#serial(async () => {
      const deck = this.#state.decks.get(deckId);
      const said = description.trim();
      const does = roles.map((role) => role.trim());
      const events: VaultEvent[] = [];
      if (deck?.description !== said)
        events.push({ ...this.#envelope(), type: "deck.described", deckId, description: said });
      if (deck?.roles.join("\n") !== does.join("\n"))
        events.push({ ...this.#envelope(), type: "deck.roles-set", deckId, roles: does });
      await this.#commitAll(events);
    });
  }

  /**
   * Picks the cards a deck's poster shows off, at most four (decision
   * mtg-i1y.119); none lets the app pick. Nothing is recorded when they are
   * the ones already picked.
   */
  setHighlights(deckId: DeckId, cards: readonly OracleId[]): Promise<void> {
    return this.#serial(async () => {
      if (this.#state.decks.get(deckId)?.highlights.join() === cards.join()) return;
      await this.#commit({
        ...this.#envelope(),
        type: "deck.highlights-set",
        deckId,
        cards: [...cards],
      });
    });
  }

  /**
   * Corrects the role a card is counted under in a deck (mtg-i1y.59); null
   * goes back to the card list's. Nothing is recorded when it is so already.
   */
  setCardRole(deckId: DeckId, oracleId: OracleId, role: CardRole | null): Promise<void> {
    return this.#serial(async () => {
      const chosen = this.#state.decks
        .get(deckId)
        ?.cardRoles.find((one) => one.oracleId === oracleId);
      if ((chosen?.role ?? null) === role) return;
      await this.#commit({
        ...this.#envelope(),
        type: "deck.card-role-set",
        deckId,
        oracleId,
        role,
      });
    });
  }

  /**
   * Sets how many cards of a role a deck aims for (mtg-e3t.73); null goes back
   * to the usual number. Nothing is recorded when it is so already.
   */
  targetRole(deckId: DeckId, role: CardRole, count: number | null): Promise<void> {
    return this.#serial(async () => {
      const set = this.#state.decks.get(deckId)?.roleTargets.find((one) => one.role === role);
      if ((set?.count ?? null) === count) return;
      await this.#commit({ ...this.#envelope(), type: "deck.role-targeted", deckId, role, count });
    });
  }

  /**
   * Makes a deck public, for anyone with its link to see, or private again
   * (decision mtg-i1y.119). Nothing is recorded when it already is.
   */
  shareDeck(deckId: DeckId, isPublic: boolean): Promise<void> {
    return this.#serial(async () => {
      if (this.#state.decks.get(deckId)?.public === isPublic) return;
      await this.#commit({ ...this.#envelope(), type: "deck.shared", deckId, public: isPublic });
    });
  }

  /**
   * Changes a deck's format (tracer 8h, mtg-i1y.85). Cards in a slot the new
   * format lacks, such as the commander, move among the deck's cards.
   */
  changeFormat(deckId: DeckId, format: DeckFormat): Promise<void> {
    return this.#serial(async () => {
      if (this.#state.decks.get(deckId)?.format === format) return;
      const moves = this.copiesInDeck(deckId)
        .filter(({ location }) => location.kind === "deck" && !hasPart(format, location.part))
        .map(({ id, location }): VaultEvent => ({
          ...this.#envelope(),
          type: "copy.moved",
          copyId: id,
          from: location,
          to: { kind: "deck", deckId, part: "main" },
        }));
      await this.#commitAll([
        ...moves,
        { ...this.#envelope(), type: "deck.format-changed", deckId, format },
      ]);
    });
  }

  /** Every copy in a deck, in whichever part of it. */
  copiesInDeck(deckId: DeckId): CopyState[] {
    return this.copies().filter(
      ({ location }) => location.kind === "deck" && location.deckId === deckId,
    );
  }

  /** Where a deck's copies would go if it were taken apart now (tracer 8e). */
  planTakeApart(deckId: DeckId, choice: TakeApartChoice): Return[] {
    return planReturns(this.#state, this.copiesInDeck(deckId), choice);
  }

  /**
   * Takes a deck apart (tracer 8e, decision mtg-i1y.84): each copy moves to
   * the place the user confirmed, all or none. A built deck becomes a list
   * deck of the cards it held, proxies too; a list deck stays one, now missing
   * them. The proxies are gone either way (tracer C3).
   */
  takeApart(deckId: DeckId, destinations: readonly CopyDestination[]): Promise<void> {
    return this.#serial(async () => {
      const deck = this.#state.decks.get(deckId);
      const events: VaultEvent[] = [];
      if (deck?.deckKind === "built") {
        const held = await this.#linesOf(this.copiesInDeck(deckId));
        const lines = [...inFormat([...held, ...deck.proxies], deck.format)];
        events.push({ ...this.#envelope(), type: "deck.became-list", deckId, lines });
      } else
        for (const proxy of deck?.proxies ?? [])
          for (let n = 0; n < proxy.count; n++) events.push(this.#proxy("removed", deckId, proxy));
      await this.#commitAll([...events, ...this.#movesOut(deckId, destinations)]);
    });
  }

  /**
   * Deletes a deck and its list (tracer 8e), its copies first moving to the
   * places the user confirmed: all of it or none. A copy without a destination
   * (one another tab just added) refuses it with DECK_NOT_EMPTY.
   */
  deleteDeck(deckId: DeckId, destinations: readonly CopyDestination[] = []): Promise<void> {
    return this.#serial(async () => {
      await this.#commitAll([
        ...this.#movesOut(deckId, destinations),
        { ...this.#envelope(), type: "deck.deleted", deckId },
      ]);
    });
  }

  /** Wishes for the printing's card (tracer W1). */
  addWish({ printingId, ...details }: WishIntent): Promise<WishId> {
    return this.#serial(async () => {
      const printing = await this.#deps.catalog.getPrinting(printingId);
      if (!printing) throw new VaultError("PRINTING_UNKNOWN");
      const wishId = WishId.parse(this.#deps.ids.next());
      const wish = { ...PLAIN_WISH, ...details, oracleId: printing.oracleId };
      await this.#commit({ ...this.#envelope(), type: "wish.added", wishId, wish });
      return wishId;
    });
  }

  /** Changes a wish: an event with only what differs, none if nothing does. */
  changeWish(wishId: WishId, details: Partial<WishDetails>): Promise<void> {
    return this.#serial(async () => {
      const wish = this.#state.wishes.get(wishId);
      if (!wish || wish.removed) throw new VaultError("WISH_UNKNOWN");
      const changes = Object.fromEntries(
        Object.entries(details).filter(
          ([field, value]) =>
            value !== undefined &&
            JSON.stringify(value) !== JSON.stringify(wish[field as keyof WishDetails]),
        ),
      );
      if (Object.keys(changes).length === 0) return;
      await this.#commit({ ...this.#envelope(), type: "wish.changed", wishId, changes });
    });
  }

  removeWish(wishId: WishId): Promise<void> {
    return this.#serial(async () => {
      await this.#commit({ ...this.#envelope(), type: "wish.removed", wishId });
    });
  }

  /**
   * Wishes for cards a deck lacks (tracer W1, mtg-i1y.44), any printing. A card
   * already wished for the deck is only raised to the count needed, so doing it
   * twice changes nothing; one wished for otherwise gets its own entry.
   */
  wishForDeck(
    deckId: DeckId,
    cards: readonly { readonly oracleId: OracleId; readonly count: number }[],
  ): Promise<void> {
    return this.#serial(async () => {
      const events: VaultEvent[] = [];
      for (const { oracleId, count: needed } of cards) {
        const count = Math.min(needed, MAX_WISH_COUNT);
        const had = this.wishes().find(
          (wish) => wish.oracleId === oracleId && wish.decks.includes(deckId),
        );
        if (!had) {
          const wishId = WishId.parse(this.#deps.ids.next());
          const wish = { ...PLAIN_WISH, oracleId, count, decks: [deckId] };
          events.push({ ...this.#envelope(), type: "wish.added", wishId, wish });
        } else if (had.count < count)
          events.push({
            ...this.#envelope(),
            type: "wish.changed",
            wishId: had.id,
            changes: { count },
          });
      }
      await this.#commitAll(events);
    });
  }

  /** The wishlist, the most wanted first. */
  wishes(): WishState[] {
    return [...this.#state.wishes.values()].filter((wish) => !wish.removed).sort(byPriority);
  }

  /** The two copies trade places in one action (decision mtg-i1y.70). */
  swapCopies(a: CopyId, b: CopyId): Promise<void> {
    return this.#serial(async () => {
      const aFrom = this.whereIs(a);
      const bFrom = this.whereIs(b);
      await this.#commit({ ...this.#envelope(), type: "copies.swapped", a, aFrom, b, bFrom });
    });
  }

  /**
   * The copy leaves the collection from where this device sees it (tracer 7).
   * Its pocket stays empty (mtg-i1y.39). `undoRemoval` can bring it back.
   */
  removeCopy(copyId: CopyId, removal: Removal): Promise<void> {
    return this.#serial(async () => {
      const from = this.whereIs(copyId);
      await this.#commit({ ...this.#envelope(), type: "copy.removed", copyId, from, removal });
    });
  }

  /**
   * Undoes the removal that took the copy out (mtg-i1y.80): it goes back where
   * it was, or to Unfiled if its pocket was filled meanwhile. Returns where it went.
   */
  undoRemoval(copyId: CopyId): Promise<Location> {
    return this.#serial(async () => {
      const copy = this.#state.copies.get(copyId);
      if (!copy?.gone) throw new VaultError("UNDO_NOT_POSSIBLE");
      // Its pocket may have been filled, or its deck deleted, meanwhile.
      const to: Location = isFree(this.#state, copy.location) ? copy.location : { kind: "unfiled" };
      await this.#commit({
        ...this.#envelope(),
        type: "copy.restored",
        copyId,
        undoes: copy.gone.by,
        to,
      });
      return to;
    });
  }

  /**
   * A trade (decision mtg-i1y.80): the copies given leave from where this
   * device sees them; the cards received come in at `to`, linked to the trade.
   * In a binder they go after the last pocket filled before the trade, so a
   * pocket a given card leaves stays empty (mtg-i1y.39). Returns the trade's id, for `undoTrade`.
   */
  trade(
    gave: readonly CopyId[],
    received: readonly ReceivedCard[],
    to: IntakeDestination = DEFAULT_DESTINATIONS.trade,
  ): Promise<EventId> {
    return this.#serial(async () => {
      const incoming = [];
      const places = this.#placesFor(to, received.length);
      for (const [i, card] of received.entries()) {
        const printing = await this.#deps.catalog.getPrinting(card.printingId);
        if (!printing) throw new VaultError("PRINTING_UNKNOWN");
        incoming.push({
          copyId: CopyId.parse(this.#deps.ids.next()),
          printingId: printing.id,
          attributes: card.attributes,
          // Trades into From Trade are written as before destinations existed.
          ...(to.kind === "from-trade" ? {} : { to: places[i] }),
        });
      }
      const envelope = this.#envelope();
      await this.#commit({
        ...envelope,
        type: "trade.made",
        gave: gave.map((copyId) => ({ copyId, from: this.whereIs(copyId) })),
        received: incoming,
      });
      return envelope.id;
    });
  }

  /**
   * Undoes a trade (mtg-i1y.80): the copies given come back where they were
   * (or Unfiled, if a pocket was filled meanwhile) and the cards received leave.
   */
  undoTrade(tradeId: EventId): Promise<void> {
    return this.#serial(async () => {
      const all = [...this.#state.copies.values()];
      const gave = all.filter((copy) => copy.gone?.by === tradeId);
      const received = all.filter((copy) => copy.receivedIn === tradeId && !copy.gone);
      if (gave.length === 0 || received.length === 0) throw new VaultError("UNDO_NOT_POSSIBLE");
      // Pockets the received cards hold are free again once they leave.
      const freed = new Set(received.map((copy) => pocketKey(copy.location)));
      const back = (to: Location): Location =>
        isFree(this.#state, to) || (to.kind === "binder" && freed.has(pocketKey(to)))
          ? to
          : { kind: "unfiled" };
      await this.#commit({
        ...this.#envelope(),
        type: "trade.undone",
        undoes: tradeId,
        gave: gave.map((copy) => ({
          copyId: copy.id,
          to: back(copy.location),
        })),
        received: received.map((copy) => copy.id),
      });
    });
  }

  /**
   * Corrects or completes a copy's details (tracer C1): a new event with only
   * the fields that differ from what this device sees, none if nothing does.
   * The printing may only change to another printing of the same card
   * (PRINTING_NOT_SAME_CARD); the card list must know both (PRINTING_UNKNOWN).
   */
  editCopy(copyId: CopyId, edit: CopyChanges): Promise<void> {
    return this.#serial(async () => {
      const copy = this.#state.copies.get(copyId);
      if (!copy) throw new VaultError("COPY_NOT_FOUND");
      if (copy.gone) throw new VaultError("COPY_GONE");
      const current: Record<string, unknown> = {
        printingId: copy.printingId,
        ...copy.attributes,
        ...copy.details,
      };
      const changed = Object.fromEntries(
        Object.entries(edit).filter(
          ([field, value]) =>
            value !== undefined && JSON.stringify(value) !== JSON.stringify(current[field]),
        ),
      );
      if (Object.keys(changed).length === 0) return;
      const changes = CopyChanges.parse(changed);
      if (edit.printingId !== undefined && edit.printingId !== copy.printingId) {
        const [was, now] = await Promise.all([
          this.#deps.catalog.getPrinting(copy.printingId),
          this.#deps.catalog.getPrinting(edit.printingId),
        ]);
        if (!was || !now) throw new VaultError("PRINTING_UNKNOWN");
        if (was.oracleId !== now.oracleId) throw new VaultError("PRINTING_NOT_SAME_CARD");
      }
      await this.#commit({ ...this.#envelope(), type: "copy.edited", copyId, changes });
    });
  }

  /** Where new cards of this kind of intake go: the user's last choice (tracer F1). */
  destinationFor(intake: Intake): IntakeDestination {
    return this.#state.destinations.get(intake) ?? DEFAULT_DESTINATIONS[intake];
  }

  /** Remembers where new cards of this kind of intake go; nothing if that is so already. */
  chooseDestination(intake: Intake, to: IntakeDestination): Promise<void> {
    return this.#serial(async () => {
      if (sameDestination(this.destinationFor(intake), to)) return;
      await this.#commit({ ...this.#envelope(), type: "intake.destination-chosen", intake, to });
    });
  }

  /** The market the user chose for prices; null until they choose, and the device's region decides (tracer V1). */
  priceSource(): PriceMarket | null {
    return this.#state.priceSource;
  }

  /** Remembers which market's prices to show; nothing if that is so already. */
  choosePriceSource(source: PriceMarket): Promise<void> {
    return this.#serial(async () => {
      if (this.#state.priceSource === source) return;
      await this.#commit({ ...this.#envelope(), type: "prices.source-chosen", source });
    });
  }

  /** The pocket the next new card takes in a binder: after its last filled one. */
  nextPocket(binderId: BinderId): BinderPocket {
    const [pocket] = pocketsAfterLast(this.#state.copies.values(), binderId, 1);
    if (!pocket) throw new Error("a binder always has a next pocket");
    return pocket;
  }

  /** Marks a copy, or takes marks off with null or false (tracer C2): an event with only what differs. */
  markCopy(copyId: CopyId, marks: Partial<CopyMarks>): Promise<void> {
    return this.#serial(async () => {
      const copy = this.#state.copies.get(copyId);
      if (!copy) throw new VaultError("COPY_NOT_FOUND");
      const changes = Object.fromEntries(
        Object.entries(marks).filter(
          ([mark, value]) =>
            value !== undefined &&
            JSON.stringify(value) !== JSON.stringify(copy.marks[mark as keyof CopyMarks]),
        ),
      );
      if (Object.keys(changes).length === 0) return;
      await this.#commit({ ...this.#envelope(), type: "copy.marked", copyId, changes });
    });
  }

  /** Makes a binder a trade binder, or an ordinary one again (tracer C2). */
  markBinder(binderId: BinderId, forTrade: boolean): Promise<void> {
    return this.#serial(async () => {
      if (this.#state.binders.get(binderId)?.forTrade === forTrade) return;
      await this.#commit({ ...this.#envelope(), type: "binder.marked", binderId, forTrade });
    });
  }

  /**
   * Makes a binder public, for anyone with its link to see, or private again
   * (decision mtg-i1y.122). Nothing is recorded when it already is.
   */
  shareBinder(binderId: BinderId, isPublic: boolean): Promise<void> {
    return this.#serial(async () => {
      if (this.#state.binders.get(binderId)?.public === isPublic) return;
      await this.#commit({
        ...this.#envelope(),
        type: "binder.shared",
        binderId,
        public: isPublic,
      });
    });
  }

  /** Every copy lent to someone. */
  lentOut(): CopyState[] {
    return this.copies().filter(({ marks }) => marks.lent !== null);
  }

  /** Every copy for sale somewhere. */
  forSale(): CopyState[] {
    return this.copies().filter(({ marks }) => marks.forSale !== null);
  }

  /** Every copy for trade: marked so itself, or in a trade binder (mtg-i1y.59). */
  tradePile(): CopyState[] {
    return this.copies().filter(
      ({ marks, location }) =>
        marks.forTrade ||
        (location.kind === "binder" && this.#state.binders.get(location.binderId)?.forTrade),
    );
  }

  /** Where a copy in the collection is. A copy that left throws COPY_GONE. */
  whereIs(copyId: CopyId): Location {
    const copy = this.#state.copies.get(copyId);
    if (!copy) throw new VaultError("COPY_NOT_FOUND");
    if (copy.gone) throw new VaultError("COPY_GONE");
    return copy.location;
  }

  copiesAt(location: Location): CopyState[] {
    return this.copies().filter((copy) => sameLocation(copy.location, location));
  }

  /** Every copy in the collection (not those that left it). */
  copies(): CopyState[] {
    return [...this.#state.copies.values()].filter((copy) => !copy.gone);
  }

  /** Any copy this collection has had, including one that left it (to name it in a notice). */
  copy(copyId: CopyId): CopyState | undefined {
    return this.#state.copies.get(copyId);
  }

  /** The copy in a binder pocket, if any. */
  occupantOf(pocket: BinderPocket): CopyState | undefined {
    const id = this.#state.pockets.get(pocketKey(pocket) ?? "");
    return id === undefined ? undefined : this.#state.copies.get(id);
  }

  binders(): BinderState[] {
    return [...this.#state.binders.values()];
  }

  boxes(): BoxState[] {
    return [...this.#state.boxes.values()];
  }

  decks(): DeckState[] {
    return [...this.#state.decks.values()].filter((deck) => !deck.deleted);
  }

  /** Any deck this collection has had, including a deleted one (to name it in a card's history). */
  deck(deckId: DeckId): DeckState | undefined {
    return this.#state.decks.get(deckId);
  }

  /** A copy's story, oldest first (tracer H1): read from the log, without what this device skipped. */
  async historyOf(copyId: CopyId): Promise<CopyStep[]> {
    const skipped = new Set(this.#skipped.map(({ event }) => event.id));
    return copyHistory(await this.#deps.store.readAll(), copyId, skipped);
  }

  /** The last page of a binder that holds a card (0 for an empty binder). */
  lastUsedPage(binderId: BinderId): number {
    let last = 0;
    for (const copy of this.copies()) {
      if (copy.location.kind === "binder" && copy.location.binderId === binderId) {
        last = Math.max(last, copy.location.page);
      }
    }
    return last;
  }

  /** Events from other devices that could not be applied here (a stale move); shown as a notice. */
  skippedEvents(): readonly SkippedEvent[] {
    return this.#skipped;
  }

  /** A place for each of `count` new cards. */
  #placesFor(to: Location | IntakeDestination, count: number): Location[] {
    if (to.kind === "binder" && !("page" in to))
      return pocketsAfterLast(this.#state.copies.values(), to.binderId, count);
    return Array.from({ length: count }, () => to);
  }

  #serial<T>(task: () => Promise<T>): Promise<T> {
    const run = this.#queue.then(task);
    // The queue moves on whether or not this task failed; the caller still sees the failure.
    this.#queue = run.catch(() => undefined);
    return run;
  }

  #envelope() {
    return {
      schemaVersion: 1 as const,
      id: EventId.parse(this.#deps.ids.next()),
      at: this.#deps.clock.now(),
    };
  }

  /** One move per copy; one that is no longer in the deck was moved on a view now stale. */
  #movesOut(deckId: DeckId, destinations: readonly CopyDestination[]): VaultEvent[] {
    return destinations.map(({ copyId, to }) => {
      const from = this.whereIs(copyId);
      if (from.kind !== "deck" || from.deckId !== deckId) throw new VaultError("COPY_NOT_THERE");
      return { ...this.#envelope(), type: "copy.moved", copyId, from, to };
    });
  }

  /** The lines of a list that names these copies' cards. The card list must know each. */
  async #linesOf(copies: readonly CopyState[]): Promise<DeckLine[]> {
    const lines = new Map<string, DeckLine>();
    for (const { printingId, location } of copies) {
      if (location.kind !== "deck") continue;
      const printing = await this.#deps.catalog.getPrinting(printingId);
      if (!printing) throw new VaultError("PRINTING_UNKNOWN");
      const { oracleId } = printing;
      const { part } = location;
      const key = `${part}:${oracleId}`;
      lines.set(key, { oracleId, part, count: (lines.get(key)?.count ?? 0) + 1 });
    }
    return [...lines.values()];
  }

  /**
   * The list decks that `state` leaves fully built become built decks with the
   * same write (decision mtg-i1y.109). A deck short of cards is told apart
   * without asking the card list anything.
   */
  async #builtNow(state: CollectionState): Promise<VaultEvent[]> {
    const events: VaultEvent[] = [];
    for (const deck of state.decks.values()) {
      if (deck.deleted || deck.deckKind !== "list") continue;
      const copies = [...state.copies.values()].filter(
        ({ gone, location }) => !gone && location.kind === "deck" && location.deckId === deck.id,
      );
      const none = () => undefined;
      // Unknown cards fill nothing, so this only passes a deck that is large enough.
      if (!isFullyBuilt({ ...deck, lines: [] }, copies, none)) continue;
      const oracles = new Map<PrintingId, OracleId>();
      for (const { printingId } of copies) {
        const printing = await this.#deps.catalog.getPrinting(printingId);
        if (printing) oracles.set(printingId, printing.oracleId);
      }
      if (isFullyBuilt(deck, copies, (id) => oracles.get(id)))
        events.push({ ...this.#envelope(), type: "deck.became-built", deckId: deck.id });
    }
    return events;
  }

  #commit(candidate: VaultEvent): Promise<void> {
    return this.#commitAll([candidate]);
  }

  /**
   * Validates against the projection first, so a rejected event is never
   * stored (D5); of several events, either all are stored or none.
   */
  async #commitAll(candidates: readonly VaultEvent[]): Promise<void> {
    if (candidates.length === 0) return;
    const events = candidates.map((candidate) => VaultEvent.parse(candidate));
    const done = applyAll(this.#state, events);
    const built = (await this.#builtNow(done)).map((candidate) => VaultEvent.parse(candidate));
    const next = applyAll(done, built);
    await this.#deps.store.append([...events, ...built]);
    this.#state = next;
  }
}

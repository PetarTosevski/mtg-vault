import { z } from "zod";
import { CopyAttributes, CopyDetails, CopyMarks } from "./copy.ts";
import {
  BinderId,
  BoxId,
  CopyId,
  DeckId,
  EventId,
  OracleId,
  PrintingId,
  SectionId,
  WishId,
} from "./ids.ts";
import { DeckFace, DeckLine, DeckPart, Intake, IntakeDestination, Location } from "./location.ts";
import { Money } from "./money.ts";
import { PriceMarket } from "./price.ts";
import { PlaceScheme } from "./scheme.ts";
import { Wish, WishDetails } from "./wish.ts";

const envelope = {
  schemaVersion: z.literal(1),
  id: EventId,
  at: z.iso.datetime(),
};

/** A physical copy enters the collection at a location. */
export const CopyAdded = z.strictObject({
  ...envelope,
  type: z.literal("copy.added"),
  copyId: CopyId,
  printingId: PrintingId,
  attributes: CopyAttributes,
  to: Location,
});
export type CopyAdded = z.infer<typeof CopyAdded>;

export const PlaceName = z.string().trim().min(1).max(80);

/** A box's sections (dividers), in order: unique ids, at most 100. */
export const BoxSections = z
  .array(z.strictObject({ id: SectionId, name: PlaceName }))
  .max(100)
  .refine((sections) => new Set(sections.map((s) => s.id)).size === sections.length, {
    message: "section ids must be unique",
  });

/** The user created a binder (3×3 pockets per page, no page limit). */
export const BinderCreated = z.strictObject({
  ...envelope,
  type: z.literal("binder.created"),
  binderId: BinderId,
  name: PlaceName,
});
export type BinderCreated = z.infer<typeof BinderCreated>;

/** The user created a bulk box with its sections (dividers), in order; possibly none. */
export const BoxCreated = z.strictObject({
  ...envelope,
  type: z.literal("box.created"),
  boxId: BoxId,
  name: PlaceName,
  sections: BoxSections,
});
export type BoxCreated = z.infer<typeof BoxCreated>;

/** The formats a deck can be created in (decisions mtg-i1y.81, .85); casual has no rules. */
export const DeckFormat = z.enum([
  "commander",
  "standard",
  "pioneer",
  "modern",
  "legacy",
  "pauper",
  "vintage",
  "oathbreaker",
  "limited",
  "casual",
]);
export type DeckFormat = z.infer<typeof DeckFormat>;

/**
 * What a deck is (decision mtg-i1y.28): "built" holds real copies; "list" is
 * a list of cards (by oracle id), each line filled by a real copy in the deck
 * or missing.
 */
export const DeckKind = z.enum(["built", "list"]);
export type DeckKind = z.infer<typeof DeckKind>;

/**
 * The user created a deck in a format (mtg-i1y.29). Decks created before list
 * decks (tracer 8c) have no `deckKind` and are built decks (rule 7: widened).
 */
export const DeckCreated = z.strictObject({
  ...envelope,
  type: z.literal("deck.created"),
  deckId: DeckId,
  name: PlaceName,
  format: DeckFormat,
  deckKind: DeckKind.optional(),
});
export type DeckCreated = z.infer<typeof DeckCreated>;

/**
 * One more of a card on a list deck's list, in its cards or its commander slot
 * (tracer 8c). The card may be one the user does not own.
 */
export const DeckLineAdded = z.strictObject({
  ...envelope,
  type: z.literal("deck.line.added"),
  deckId: DeckId,
  oracleId: OracleId,
  part: DeckPart,
});
export type DeckLineAdded = z.infer<typeof DeckLineAdded>;

/** One fewer of a card on a list deck's list (tracer 8c). Real copies in the deck stay where they are. */
export const DeckLineRemoved = z.strictObject({
  ...envelope,
  type: z.literal("deck.line.removed"),
  deckId: DeckId,
  oracleId: OracleId,
  part: DeckPart,
});
export type DeckLineRemoved = z.infer<typeof DeckLineRemoved>;

/**
 * One more proxy of a card in a deck, built or list (tracer C3, decisions
 * mtg-i1y.43, .88): a stand-in that counts as a card of the deck but is not
 * a card the user owns.
 */
export const DeckProxyAdded = z.strictObject({
  ...envelope,
  type: z.literal("deck.proxy.added"),
  deckId: DeckId,
  oracleId: OracleId,
  part: DeckPart,
});
export type DeckProxyAdded = z.infer<typeof DeckProxyAdded>;

/** One proxy fewer of a card in a deck. */
export const DeckProxyRemoved = z.strictObject({
  ...envelope,
  type: z.literal("deck.proxy.removed"),
  deckId: DeckId,
  oracleId: OracleId,
  part: DeckPart,
});
export type DeckProxyRemoved = z.infer<typeof DeckProxyRemoved>;

/**
 * A built deck became a list deck that lists `lines` (tracer 8e, mtg-i1y.84):
 * the cards it held when it was taken apart. One event, not a line at a time,
 * so two devices taking the same deck apart never list its cards twice. Its
 * proxies are listed among them and are gone with it (tracer C3).
 */
export const DeckBecameList = z.strictObject({
  ...envelope,
  type: z.literal("deck.became-list"),
  deckId: DeckId,
  lines: z.array(DeckLine).max(1000),
});
export type DeckBecameList = z.infer<typeof DeckBecameList>;

/**
 * A list deck became a built deck (decision mtg-i1y.109): every card it listed
 * is one of the user's copies in it and it has reached its format's size, so
 * its list is done with, and so are proxies left over on it. Sent by the device that saw it
 * happen; a deck that is built already stays as it is (rule 11).
 */
export const DeckBecameBuilt = z.strictObject({
  ...envelope,
  type: z.literal("deck.became-built"),
  deckId: DeckId,
});
export type DeckBecameBuilt = z.infer<typeof DeckBecameBuilt>;

/**
 * The user picked a card as the deck's face, or none (tracer 8h, mtg-i1y.33):
 * for formats without a commander, whose face it is otherwise.
 */
export const DeckFaceChosen = z.strictObject({
  ...envelope,
  type: z.literal("deck.face-chosen"),
  deckId: DeckId,
  face: DeckFace.nullable(),
});
export type DeckFaceChosen = z.infer<typeof DeckFaceChosen>;

/**
 * The user linked a token to a deck, or took the link away (tracer F6,
 * decision mtg-1fb): the deck lists the tokens it makes, each as the printing
 * whose art shows. A link is not a copy: no number is kept, and one token can
 * be linked to any number of decks. Linking a linked token, or unlinking one
 * that is not, changes nothing.
 */
export const DeckTokenLinked = z.strictObject({
  ...envelope,
  type: z.literal("deck.token.linked"),
  deckId: DeckId,
  printingId: PrintingId,
});
export type DeckTokenLinked = z.infer<typeof DeckTokenLinked>;

export const DeckTokenUnlinked = z.strictObject({
  ...envelope,
  type: z.literal("deck.token.unlinked"),
  deckId: DeckId,
  printingId: PrintingId,
});
export type DeckTokenUnlinked = z.infer<typeof DeckTokenUnlinked>;

/** A Commander bracket, 1 (Exhibition) to 5 (cEDH). */
export const Bracket = z.int().min(1).max(5);
export type Bracket = z.infer<typeof Bracket>;

/**
 * The user set the bracket a deck aims for, or took the aim away with null
 * (tracer G4, decision mtg-i1y.59 point 1). The deck's estimated bracket is
 * shown against it.
 */
export const DeckBracketTargeted = z.strictObject({
  ...envelope,
  type: z.literal("deck.bracket.targeted"),
  deckId: DeckId,
  bracket: Bracket.nullable(),
});
export type DeckBracketTargeted = z.infer<typeof DeckBracketTargeted>;

/** What a deck's owner wrote about it; empty for nothing (decision mtg-i1y.119). */
export const DeckDescription = z.string().trim().max(1000);

/**
 * What a deck does, in its owner's words ("Big Mana", "Burn"): at most eight
 * short labels, none twice whatever its capitals (decision mtg-i1y.119).
 */
export const DeckRoles = z
  .array(z.string().trim().min(1).max(30))
  .max(8)
  .refine((roles) => new Set(roles.map((role) => role.toLowerCase())).size === roles.length, {
    message: "a role is listed twice",
  });
export type DeckRoles = z.infer<typeof DeckRoles>;

/** The user wrote, changed or emptied a deck's description (decision mtg-i1y.119). */
export const DeckDescribed = z.strictObject({
  ...envelope,
  type: z.literal("deck.described"),
  deckId: DeckId,
  description: DeckDescription,
});
export type DeckDescribed = z.infer<typeof DeckDescribed>;

/** The user set a deck's roles, all of them at once: they are one short setting (decision mtg-i1y.119). */
export const DeckRolesSet = z.strictObject({
  ...envelope,
  type: z.literal("deck.roles-set"),
  deckId: DeckId,
  roles: DeckRoles,
});
export type DeckRolesSet = z.infer<typeof DeckRolesSet>;

/** The roles a card can be counted under in a deck. */
export const CardRole = z.enum([
  "ramp",
  "draw",
  "interaction",
  "board-wipe",
  "tutor",
  "plan",
  "land",
]);
export type CardRole = z.infer<typeof CardRole>;

/** The role the user says a card has in one deck, whatever the card list makes of it. */
export const CardRoleChoice = z.strictObject({ oracleId: OracleId, role: CardRole });
export type CardRoleChoice = z.infer<typeof CardRoleChoice>;

/** The user corrected the role a card is counted under in a deck; null goes back to the card list's (mtg-i1y.59). */
export const DeckCardRoleSet = z.strictObject({
  ...envelope,
  type: z.literal("deck.card-role-set"),
  deckId: DeckId,
  oracleId: OracleId,
  role: CardRole.nullable(),
});
export type DeckCardRoleSet = z.infer<typeof DeckCardRoleSet>;

/** The most cards of a role a deck can aim for. */
export const MAX_ROLE_TARGET = 99;

/** How many cards of a role the user wants in one deck, instead of the usual number. */
export const RoleTarget = z.strictObject({
  role: CardRole,
  count: z.int().min(0).max(MAX_ROLE_TARGET),
});
export type RoleTarget = z.infer<typeof RoleTarget>;

/** The user set how many cards of a role a deck aims for; null goes back to the usual number (mtg-e3t.73). */
export const DeckRoleTargeted = z.strictObject({
  ...envelope,
  type: z.literal("deck.role-targeted"),
  deckId: DeckId,
  role: CardRole,
  count: RoleTarget.shape.count.nullable(),
});
export type DeckRoleTargeted = z.infer<typeof DeckRoleTargeted>;

/** The cards a deck's owner picked to show off on its poster: at most four, none twice (decision mtg-i1y.119). */
export const DeckHighlights = z
  .array(OracleId)
  .max(4)
  .refine((cards) => new Set(cards).size === cards.length, { message: "a card is picked twice" });
export type DeckHighlights = z.infer<typeof DeckHighlights>;

/** The user picked a deck's highlights, all of them at once; none means the app picks (decision mtg-i1y.119). */
export const DeckHighlightsSet = z.strictObject({
  ...envelope,
  type: z.literal("deck.highlights-set"),
  deckId: DeckId,
  cards: DeckHighlights,
});
export type DeckHighlightsSet = z.infer<typeof DeckHighlightsSet>;

/**
 * The user made a deck public, or private again (decision mtg-i1y.119). A
 * public deck can be seen by anyone who has its link: its name, description,
 * roles and cards, never where the copies came from or what they cost.
 */
export const DeckShared = z.strictObject({
  ...envelope,
  type: z.literal("deck.shared"),
  deckId: DeckId,
  public: z.boolean(),
});
export type DeckShared = z.infer<typeof DeckShared>;

/**
 * The deck's format changed (tracer 8h, mtg-i1y.85). Copies in a slot the new
 * format lacks are moved out first; a list deck's lines in such a slot become
 * lines of its cards with this event.
 */
export const DeckFormatChanged = z.strictObject({
  ...envelope,
  type: z.literal("deck.format-changed"),
  deckId: DeckId,
  format: DeckFormat,
});
export type DeckFormatChanged = z.infer<typeof DeckFormatChanged>;

/**
 * The user deleted a deck (tracer 8e, mtg-i1y.84). It must hold no copies:
 * they are moved out first, so deleting a deck never loses a card (rule 9).
 */
export const DeckDeleted = z.strictObject({
  ...envelope,
  type: z.literal("deck.deleted"),
  deckId: DeckId,
});
export type DeckDeleted = z.infer<typeof DeckDeleted>;

/**
 * A copy moved from one place to another. `from` records where the device saw
 * it, so a move decided on a stale view can be recognised (rule 9).
 */
export const CopyMoved = z.strictObject({
  ...envelope,
  type: z.literal("copy.moved"),
  copyId: CopyId,
  from: Location,
  to: Location,
});
export type CopyMoved = z.infer<typeof CopyMoved>;

/** Two copies traded places in one action (mtg-i1y.70): `a` goes to `bFrom`, `b` to `aFrom`. */
export const CopiesSwapped = z.strictObject({
  ...envelope,
  type: z.literal("copies.swapped"),
  a: CopyId,
  aFrom: Location,
  b: CopyId,
  bFrom: Location,
});
export type CopiesSwapped = z.infer<typeof CopiesSwapped>;

/** Free text naming who bought a card (mtg-i1y.80); people who use the app may come later. */
export const BuyerName = z.string().trim().min(1).max(80);

/**
 * Why a copy left the collection (decisions mtg-i1y.77, .40, .80). "mistake"
 * is a correction: the copy was never really owned, so it never counts as a
 * sale or a loss. A sale may say what it fetched (never negative) and who
 * bought it. Trades are their own event (TradeMade).
 */
export const Removal = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("mistake") }),
  z.strictObject({
    kind: z.literal("sold"),
    price: Money.refine((money) => money.amount >= 0, "a price is never negative").nullable(),
    buyer: BuyerName.nullable(),
  }),
  z.strictObject({ kind: z.literal("lost-or-damaged") }),
]);
export type Removal = z.infer<typeof Removal>;

/**
 * A copy left the collection from `from` (where the device saw it, as in
 * CopyMoved). Its pocket stays empty (mtg-i1y.39); the copy stays in the log.
 */
export const CopyRemoved = z.strictObject({
  ...envelope,
  type: z.literal("copy.removed"),
  copyId: CopyId,
  from: Location,
  removal: Removal,
});
export type CopyRemoved = z.infer<typeof CopyRemoved>;

/**
 * Undo of a removal (mtg-i1y.80): the copy is back, at `to` (where it was, or
 * Unfiled if its pocket was filled meanwhile). `undoes` is the removal's id.
 */
export const CopyRestored = z.strictObject({
  ...envelope,
  type: z.literal("copy.restored"),
  copyId: CopyId,
  undoes: EventId,
  to: Location,
});
export type CopyRestored = z.infer<typeof CopyRestored>;

/** At most this many cards on either side of one trade. */
export const MAX_TRADE_CARDS = 100;

/**
 * A trade (decisions mtg-i1y.40, .80): the copies given leave the collection
 * from where the device saw them, and the copies received enter it at `to`,
 * linked to this trade by its event id. One event, so a trade is never half
 * recorded. Without a `to` a copy goes to From Trade, as in every trade
 * written before destinations (tracer F1; rule 7: widened).
 */
export const TradeMade = z.strictObject({
  ...envelope,
  type: z.literal("trade.made"),
  gave: z
    .array(z.strictObject({ copyId: CopyId, from: Location }))
    .min(1)
    .max(MAX_TRADE_CARDS),
  received: z
    .array(
      z.strictObject({
        copyId: CopyId,
        printingId: PrintingId,
        attributes: CopyAttributes,
        to: Location.optional(),
      }),
    )
    .min(1)
    .max(MAX_TRADE_CARDS),
});
export type TradeMade = z.infer<typeof TradeMade>;

/**
 * Undo of a trade (mtg-i1y.80): the copies given come back, each at its `to`
 * (where it was, or Unfiled if its pocket was filled), and the copies
 * received leave again. `undoes` is the trade's event id.
 */
export const TradeUndone = z.strictObject({
  ...envelope,
  type: z.literal("trade.undone"),
  undoes: EventId,
  gave: z
    .array(z.strictObject({ copyId: CopyId, to: Location }))
    .min(1)
    .max(MAX_TRADE_CARDS),
  received: z.array(CopyId).min(1).max(MAX_TRADE_CARDS),
});
export type TradeUndone = z.infer<typeof TradeUndone>;

/**
 * What one edit of a copy changes (decisions mtg-i1y.47, .82): only the
 * fields the user changed, each set to its new value, so edits of different
 * fields from two devices both count. The printing may change to another
 * printing of the same card (checked on the device, with the card list).
 */
export const CopyChanges = z
  .strictObject({
    printingId: PrintingId,
    ...CopyAttributes.shape,
    ...CopyDetails.shape,
  })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, "an edit changes something");
export type CopyChanges = z.infer<typeof CopyChanges>;

/** The user corrected or completed a copy's details. Earlier events stay as they were (rule 8). */
export const CopyEdited = z.strictObject({
  ...envelope,
  type: z.literal("copy.edited"),
  copyId: CopyId,
  changes: CopyChanges,
});
export type CopyEdited = z.infer<typeof CopyEdited>;

/** The user marked a copy as lent, for sale or for trade, or took a mark off (tracer C2): only what changed. */
export const CopyMarked = z.strictObject({
  ...envelope,
  type: z.literal("copy.marked"),
  copyId: CopyId,
  changes: CopyMarks.partial().refine(
    (changes) => Object.keys(changes).length > 0,
    "a mark changes something",
  ),
});
export type CopyMarked = z.infer<typeof CopyMarked>;

/** Whether a binder is a trade binder, whose cards are all for trade (tracer C2, mtg-i1y.59). */
export const BinderMarked = z.strictObject({
  ...envelope,
  type: z.literal("binder.marked"),
  binderId: BinderId,
  forTrade: z.boolean(),
});
export type BinderMarked = z.infer<typeof BinderMarked>;

/** What a binder is for, or null for a binder without a scheme (tracer F1, mtg-i1y.54). */
export const BinderSchemeSet = z.strictObject({
  ...envelope,
  type: z.literal("binder.scheme-set"),
  binderId: BinderId,
  scheme: PlaceScheme.nullable(),
});
export type BinderSchemeSet = z.infer<typeof BinderSchemeSet>;

/** The user made a binder public, for anyone with its link to see, or private again (decision mtg-i1y.122). */
export const BinderShared = z.strictObject({
  ...envelope,
  type: z.literal("binder.shared"),
  binderId: BinderId,
  public: z.boolean(),
});
export type BinderShared = z.infer<typeof BinderShared>;

/** What a box is for, or null for a box without a scheme (tracer F2, mtg-i1y.103). */
export const BoxSchemeSet = z.strictObject({
  ...envelope,
  type: z.literal("box.scheme-set"),
  boxId: BoxId,
  scheme: PlaceScheme.nullable(),
});
export type BoxSchemeSet = z.infer<typeof BoxSchemeSet>;

/** The user wished for a card (tracer W1, decisions mtg-i1y.42, .88). */
export const WishAdded = z.strictObject({
  ...envelope,
  type: z.literal("wish.added"),
  wishId: WishId,
  wish: Wish,
});
export type WishAdded = z.infer<typeof WishAdded>;

/** The user changed a wish: only what changed, so two devices changing different things both count. */
export const WishChanged = z.strictObject({
  ...envelope,
  type: z.literal("wish.changed"),
  wishId: WishId,
  changes: WishDetails.partial().refine(
    (changes) => Object.keys(changes).length > 0,
    "a change changes something",
  ),
});
export type WishChanged = z.infer<typeof WishChanged>;

/** The card is no longer wished for. */
export const WishRemoved = z.strictObject({
  ...envelope,
  type: z.literal("wish.removed"),
  wishId: WishId,
});
export type WishRemoved = z.infer<typeof WishRemoved>;

/** The user chose where new cards of one kind of intake go, from now on (tracer F1, mtg-i1y.88). */
export const IntakeDestinationChosen = z.strictObject({
  ...envelope,
  type: z.literal("intake.destination-chosen"),
  intake: Intake,
  to: IntakeDestination,
});
export type IntakeDestinationChosen = z.infer<typeof IntakeDestinationChosen>;

/** The user chose which market's prices the app shows and values cards by (tracer V1, mtg-i1y.106). */
export const PriceSourceChosen = z.strictObject({
  ...envelope,
  type: z.literal("prices.source-chosen"),
  source: PriceMarket,
});
export type PriceSourceChosen = z.infer<typeof PriceSourceChosen>;

/** Every event in the collection log (rule 8). Readers dispatch on `type` and `schemaVersion` (rule 7). */
export const VaultEvent = z.discriminatedUnion("type", [
  CopyAdded,
  BinderCreated,
  BoxCreated,
  DeckCreated,
  DeckLineAdded,
  DeckLineRemoved,
  DeckProxyAdded,
  DeckProxyRemoved,
  DeckBecameList,
  DeckBecameBuilt,
  DeckFaceChosen,
  DeckTokenLinked,
  DeckTokenUnlinked,
  DeckBracketTargeted,
  DeckDescribed,
  DeckRolesSet,
  DeckShared,
  DeckHighlightsSet,
  DeckCardRoleSet,
  DeckRoleTargeted,
  DeckFormatChanged,
  DeckDeleted,
  CopyMoved,
  CopiesSwapped,
  CopyRemoved,
  CopyRestored,
  TradeMade,
  TradeUndone,
  CopyEdited,
  CopyMarked,
  BinderMarked,
  BinderSchemeSet,
  BinderShared,
  BoxSchemeSet,
  WishAdded,
  WishChanged,
  WishRemoved,
  IntakeDestinationChosen,
  PriceSourceChosen,
]);
export type VaultEvent = z.infer<typeof VaultEvent>;

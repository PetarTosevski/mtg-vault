// Rule E1: one `as const` object per domain, code → default message.
// Tests and UI check the code, never the message (E3).

export const CollectionErrors = {
  COPY_NOT_FOUND: "That copy is not in the collection.",
  COPY_ALREADY_EXISTS: "That copy is already in the collection.",
  PRINTING_UNKNOWN: "That printing is not in the card catalog.",
  PRINTING_NOT_SAME_CARD: "A copy can only change to another printing of the same card.",
  PLACE_UNKNOWN: "That binder, box, section or deck does not exist.",
  PLACE_ALREADY_EXISTS: "That binder, box or deck already exists.",
  POCKET_TAKEN: "That pocket already holds a card.",
  COPY_NOT_THERE: "That card has moved since you last looked. Check where it is and try again.",
  SAME_PLACE: "The card is already there.",
  SWAP_WITH_ITSELF: "A card cannot swap places with itself.",
  COPY_GONE: "That card has left the collection.",
  UNDO_NOT_POSSIBLE: "That can no longer be undone.",
  NOT_A_LIST_DECK: "Only a list deck has a list of cards.",
  NOT_A_BUILT_DECK: "That deck is a list deck already.",
  DECK_NOT_EMPTY: "That deck still holds cards. Take them out first.",
  DECK_SLOT_IN_USE: "A card is in a slot the new format does not have.",
  WISH_UNKNOWN: "That card is no longer on the wishlist.",
  WISH_ALREADY_EXISTS: "That wish is already on the wishlist.",
  NO_SUCH_PROXY: "That proxy is no longer in the deck.",
  NOT_ON_THE_LIST: "That card is not on the deck's list.",
} as const satisfies Record<string, string>;

/** The codes an event can break a collection rule with: what the server refuses a pushed event for. */
export type CollectionErrorCode = keyof typeof CollectionErrors;

export function isCollectionErrorCode(code: string): code is CollectionErrorCode {
  return Object.hasOwn(CollectionErrors, code);
}

export const SyncErrors = {
  SIGNED_OUT: "Sign in again to keep your collection in sync.",
  EVENT_REJECTED: "The server refused a change from this device.",
} as const satisfies Record<string, string>;

export const AuthErrors = {
  EMAIL_INVALID: "That doesn't look like an email address.",
  CODE_RATE_LIMITED: "Too many codes for this address. Try again in an hour.",
  CODE_WRONG: "That code didn't work. Check it, or send a new one.",
  EMAIL_NOT_CONFIGURED: "Sign-in emails can't be sent right now.",
  USERNAME_INVALID: "A username is 3 to 20 letters, digits and underscores.",
  USERNAME_TAKEN: "Someone else has that username. Try another.",
} as const satisfies Record<string, string>;

export const DeviceErrors = {
  STORAGE_NOT_ANSWERING:
    "This device's copy of the vault did not answer. If the vault is open in another tab, close that tab and reload.",
  OPEN_TIMED_OUT: "Opening the vault on this device took too long.",
} as const satisfies Record<string, string>;

/** Loading a deck from its link on another site (tracer I3). */
const DeckLinkErrors = {
  DECK_LINK_NOT_FOUND: "There is no public deck at that link. Check that the deck isn't private.",
  DECK_SITE_NOT_ANSWERING:
    "The site did not answer. Try again in a moment, or paste the deck as text.",
  DECK_LINK_RATE_LIMITED: "Too many decks loaded from links. Try again in a few minutes.",
  DECK_LINK_UNREADABLE:
    "The site answered with something this app can't read. Copy the deck as text there and paste it here.",
} as const satisfies Record<string, string>;

/** Preconstructed products (decision mtg-i1y.116): the list of them, and one's cards. */
const PreconErrors = {
  PRECONS_NOT_LOADED: "The preconstructed products could not be loaded. Try again in a moment.",
} as const satisfies Record<string, string>;

/** A deck or binder someone made public, opened by its link (decisions mtg-i1y.119, mtg-i1y.122). */
const PublicDeckErrors = {
  PUBLIC_DECK_NOT_FOUND:
    "There is no public deck at this link. Its owner may have made it private.",
  PUBLIC_DECK_NOT_REACHED: "The deck could not be loaded. Check your connection and try again.",
  PUBLIC_BINDER_NOT_FOUND:
    "There is no public binder at this link. Its owner may have made it private.",
  PUBLIC_BINDER_NOT_REACHED: "The binder could not be loaded. Check your connection and try again.",
} as const satisfies Record<string, string>;

/** Reading a card's recorded prices from the server (tracer PH1). */
const PriceErrors = {
  PRICE_HISTORY_NOT_REACHED: "The prices could not be read. Check your connection and try again.",
} as const satisfies Record<string, string>;

const ALL = {
  ...CollectionErrors,
  ...SyncErrors,
  ...AuthErrors,
  ...DeviceErrors,
  ...DeckLinkErrors,
  ...PreconErrors,
  ...PublicDeckErrors,
  ...PriceErrors,
} as const;

export type VaultErrorCode = keyof typeof ALL;

export class VaultError extends Error {
  readonly code: VaultErrorCode;

  constructor(code: VaultErrorCode, message: string = ALL[code]) {
    super(message);
    this.name = "VaultError";
    this.code = code;
  }
}

export function isVaultError(error: unknown, code?: VaultErrorCode): error is VaultError {
  return error instanceof VaultError && (code === undefined || error.code === code);
}

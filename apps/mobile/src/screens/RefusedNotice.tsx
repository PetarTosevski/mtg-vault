import type { RefusedChange, Vault } from "@mtg/core";
import type { CopyId, DeckId, PrintingId } from "@mtg/protocol";
import { StyleSheet, Text, View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import { colors, fonts } from "../theme.ts";
import { useCardNames } from "../use-card-names.ts";
import { useVault } from "../vault-context.tsx";
import { Button } from "./places/ui.tsx";

/**
 * Tells the user that changes made on this device were undone because the
 * server refused them (tracer 5b; decision mtg-i1y.55: rejected events roll
 * back with a notice). Stays until dismissed.
 */
export function RefusedNotice({ style }: { style?: StyleProp<ViewStyle> }) {
  const { vault, refused, dismissRefused } = useVault();
  const copies = refused.flatMap(({ event }) => copiesOf(event));
  const nameOf = useCardNames(copies.flatMap((id) => printingOf(vault, id) ?? []));
  if (refused.length === 0) return null;

  const cardName = (id: CopyId) => {
    const printing = printingOf(vault, id);
    return printing ? nameOf(printing) : "a card";
  };
  const deckName = (id: DeckId) => vault.decks().find((deck) => deck.id === id)?.name ?? "a deck";
  return (
    <View style={[styles.notice, style]}>
      {/* One alert text (title and lines), so a screen reader reads it whole; the button stays its own control. */}
      <Text role="alert" style={styles.line}>
        <Text style={styles.title}>
          {refused.length === 1
            ? "A change on this device was undone"
            : `${refused.length} changes on this device were undone`}
        </Text>
        {refused.map((change) => `\n${describeRefusal(change, cardName, deckName)}`).join("")}
      </Text>
      <View style={styles.actions}>
        <Button label="OK" name="Dismiss the undone changes notice" onPress={dismissRefused} />
      </View>
    </View>
  );
}

function copiesOf(event: RefusedChange["event"]): CopyId[] {
  switch (event.type) {
    case "copy.moved":
      return [event.copyId];
    case "copies.swapped":
      return [event.a, event.b];
    case "copy.removed":
    case "copy.restored":
    case "copy.edited":
    case "copy.marked":
      return [event.copyId];
    case "trade.made":
    case "trade.undone":
      return event.gave.map((given) => given.copyId);
    case "copy.added":
    case "intake.destination-chosen":
    case "prices.source-chosen":
    case "binder.created":
    case "binder.marked":
    case "binder.scheme-set":
    case "binder.shared":
    case "box.scheme-set":
    case "box.created":
    case "deck.created":
    case "deck.line.added":
    case "deck.line.removed":
    case "deck.proxy.added":
    case "deck.proxy.removed":
    case "deck.token.linked":
    case "deck.token.unlinked":
    case "deck.bracket.targeted":
    case "deck.described":
    case "deck.roles-set":
    case "deck.shared":
    case "deck.highlights-set":
    case "deck.card-role-set":
    case "deck.role-targeted":
    case "wish.added":
    case "wish.changed":
    case "wish.removed":
    case "deck.became-list":
    case "deck.became-built":
    case "deck.face-chosen":
    case "deck.format-changed":
    case "deck.deleted":
      return [];
  }
}

/** Also for a card that has left the collection, so the notice can still name it. */
function printingOf(vault: Vault, id: CopyId): PrintingId | undefined {
  return vault.copy(id)?.printingId;
}

/** One line per refused change, chosen by its error code (E3), never by message text. */
function describeRefusal(
  change: RefusedChange,
  cardName: (id: CopyId) => string,
  deckName: (id: DeckId) => string,
): string {
  const { event, code } = change;
  const what = changeOf(event, cardName, deckName);
  if (what === null) return "A change clashed with one from another device.";
  switch (code) {
    case "COPY_NOT_THERE":
      return `${what}: another device had already moved it.`;
    case "POCKET_TAKEN":
      return `${what}: another device had already filled that pocket.`;
    case "PLACE_UNKNOWN":
      return `${what}: that binder, box or deck isn't in your collection.`;
    case "COPY_GONE":
      return `${what}: another device had already taken it out of the collection.`;
    case "UNDO_NOT_POSSIBLE":
      return `${what}: another device had already changed it.`;
    case "NOT_ON_THE_LIST":
      return `${what}: another device had already taken it off the list.`;
    case "NO_SUCH_PROXY":
      return `${what}: another device had already taken it out.`;
    case "DECK_NOT_EMPTY":
      return `${what}: another device had put a card in it.`;
    case "DECK_SLOT_IN_USE":
      return `${what}: another device had put a card in a slot the new format lacks.`;
    case "NOT_A_BUILT_DECK":
      return `${what}: another device had already done it.`;
    case "WISH_UNKNOWN":
      return `${what}: another device had already taken it off.`;
    case "WISH_ALREADY_EXISTS":
    case "NOT_A_LIST_DECK":
    case "COPY_NOT_FOUND":
    case "COPY_ALREADY_EXISTS":
    case "PRINTING_UNKNOWN":
    case "PRINTING_NOT_SAME_CARD":
    case "PLACE_ALREADY_EXISTS":
    case "SAME_PLACE":
    case "SWAP_WITH_ITSELF":
      return `${what}: it clashed with a change from another device.`;
  }
}

/** The change as the notice names it; null for one that names no card. */
function changeOf(
  event: RefusedChange["event"],
  cardName: (id: CopyId) => string,
  deckName: (id: DeckId) => string,
): string | null {
  switch (event.type) {
    case "copy.moved":
      return `Moving ${cardName(event.copyId)}`;
    case "copies.swapped":
      return `Swapping ${cardName(event.a)} and ${cardName(event.b)}`;
    case "copy.removed":
      return `Taking out ${cardName(event.copyId)}`;
    case "copy.restored":
      return `Putting back ${cardName(event.copyId)}`;
    case "trade.made":
      return `Trading ${event.gave.map((given) => cardName(given.copyId)).join(", ")}`;
    case "trade.undone":
      return `Undoing the trade of ${event.gave.map((given) => cardName(given.copyId)).join(", ")}`;
    case "copy.edited":
      return `Editing the details of ${cardName(event.copyId)}`;
    case "copy.marked":
      return `Marking ${cardName(event.copyId)}`;
    case "binder.marked":
      return "Changing a trade binder";
    case "binder.scheme-set":
      return "Changing what a binder is for";
    case "binder.shared":
      return "Changing who can see a binder";
    case "box.scheme-set":
      return "Changing what a box is for";
    case "deck.line.added":
      return `Listing a card in ${deckName(event.deckId)}`;
    case "deck.line.removed":
      return `Taking a card off the list of ${deckName(event.deckId)}`;
    case "deck.proxy.added":
    case "deck.proxy.removed":
      return `Changing the proxies in ${deckName(event.deckId)}`;
    case "deck.token.linked":
    case "deck.token.unlinked":
      return `Changing the tokens of ${deckName(event.deckId)}`;
    case "deck.bracket.targeted":
      return `Setting the bracket of ${deckName(event.deckId)}`;
    case "deck.described":
    case "deck.roles-set":
    case "deck.highlights-set":
    case "deck.card-role-set":
    case "deck.role-targeted":
      return `Describing ${deckName(event.deckId)}`;
    case "deck.shared":
      return `Making ${deckName(event.deckId)} ${event.public ? "public" : "private"}`;
    case "wish.added":
      return "Adding to the wishlist";
    case "wish.changed":
    case "wish.removed":
      return "Changing the wishlist";
    case "intake.destination-chosen":
      return "Choosing where new cards go";
    case "prices.source-chosen":
      return "Choosing where prices come from";
    case "deck.became-list":
      return `Taking ${deckName(event.deckId)} apart`;
    case "deck.became-built":
      return `Making ${deckName(event.deckId)} a built deck`;
    case "deck.face-chosen":
      return `Choosing the face of ${deckName(event.deckId)}`;
    case "deck.format-changed":
      return `Changing the format of ${deckName(event.deckId)}`;
    case "deck.deleted":
      return `Deleting ${deckName(event.deckId)}`;
    case "copy.added":
    case "binder.created":
    case "box.created":
    case "deck.created":
      return null;
  }
}

const styles = StyleSheet.create({
  notice: {
    padding: 14,
    gap: 6,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.danger,
  },
  title: { fontFamily: fonts.bodySemibold },
  line: { fontFamily: fonts.body, color: colors.text, fontSize: 14, lineHeight: 21 },
  actions: { flexDirection: "row", justifyContent: "flex-end" },
});

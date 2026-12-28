import type { Vault } from "@mtg/core";
import type { IntakeDestination, Location } from "@mtg/protocol";
import { sideOf, slotName } from "../decks/formats.ts";

/** A location as people say it: "Rares, page 3, row 1, column 2", "Bulk, Blue", "Unfiled", "From Trade" (rule C6). */
export function describeLocation(vault: Vault, location: Location): string {
  switch (location.kind) {
    case "unfiled":
      return "Unfiled";
    case "from-trade":
      return "From Trade";
    case "deck": {
      // A deleted deck keeps its name, for a card's history.
      const deck = vault.deck(location.deckId);
      const name = deck?.name ?? "A deck";
      if (location.part === "main") return name;
      if (!deck) return name;
      const { format } = deck;
      const part =
        location.part === "side" ? sideOf(format).place : slotName(format, location.part);
      return `${name}, ${part}`;
    }
    case "binder": {
      const name = vault.binders().find((b) => b.id === location.binderId)?.name ?? "A binder";
      return `${name}, page ${location.page}, row ${location.row}, column ${location.column}`;
    }
    case "box": {
      const box = vault.boxes().find((b) => b.id === location.boxId);
      const section = box?.sections.find((s) => s.id === location.sectionId)?.name;
      return section ? `${box?.name ?? "A box"}, ${section}` : (box?.name ?? "A box");
    }
  }
}

/** A destination of new cards by its name: "Rares", "Bulk, Blue", "Unfiled" (tracer F1). */
export function destinationName(vault: Vault, to: IntakeDestination): string {
  if (to.kind !== "binder") return describeLocation(vault, to);
  return vault.binders().find((b) => b.id === to.binderId)?.name ?? "A binder";
}

/** Where the next new card goes, with the pocket if it is a binder: "Rares, page 3, row 1, column 2". */
export function describeDestination(vault: Vault, to: IntakeDestination): string {
  return describeLocation(vault, to.kind === "binder" ? vault.nextPocket(to.binderId) : to);
}

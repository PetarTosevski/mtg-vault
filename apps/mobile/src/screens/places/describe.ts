import type { Vault } from "@mtg/core";
import type { Location } from "@mtg/protocol";
import { sideOf } from "../decks/formats.ts";

/** A location as people say it: "Rares, page 3, row 1, column 2", "Bulk, Blue", "Unfiled", "From Trade" (rule C6). */
export function describeLocation(vault: Vault, location: Location): string {
  switch (location.kind) {
    case "unfiled":
      return "Unfiled";
    case "from-trade":
      return "From Trade";
    case "deck": {
      const deck = vault.decks().find((d) => d.id === location.deckId);
      const name = deck?.name ?? "A deck";
      if (location.part === "main") return name;
      const side = deck ? sideOf(deck.format).place : "beside it";
      return `${name}, ${location.part === "side" ? side : location.part}`;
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

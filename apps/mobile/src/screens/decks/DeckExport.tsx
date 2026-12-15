import { isVaultError } from "@mtg/core";
import type { DeckState } from "@mtg/core";
import { DECK_EXPORT_FORMATS, deckCardLines, deckFileName } from "@mtg/export-deck";
import type { DeckEntry, DeckExportFormat } from "@mtg/export-deck";
import { useState } from "react";
import { localDate } from "../../local-date.ts";
import { canSaveFiles, saveTextFile } from "../../save-file";
import { useVault } from "../../vault-context.tsx";
import { Button, ErrorText, Muted, Row } from "../places/ui.tsx";

/**
 * Export one deck as text (tracer 8g, decision mtg-i1y.59 point 9): plain,
 * Moxfield/Archidekt or Arena. Shown where this platform can save a file
 * (the web for now) and the deck has cards; ready once the card list is.
 */
export function DeckExport({ deck, entries }: { deck: DeckState; entries: readonly DeckEntry[] }) {
  const { catalog, catalogStatus } = useVault();
  const [error, setError] = useState<string | null>(null);
  if (!canSaveFiles || entries.length === 0) return null;
  const ready = catalogStatus.state === "ready";

  async function download(format: DeckExportFormat) {
    setError(null);
    try {
      const lines = await deckCardLines(entries, catalog);
      saveTextFile(
        deckFileName(format, deck.name, localDate(new Date())),
        format.mediaType,
        format.write(lines),
      );
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    }
  }

  return (
    <>
      <Row>
        <Muted>Export</Muted>
        {DECK_EXPORT_FORMATS.map((format) => (
          <Button
            key={format.id}
            label={format.label}
            name={`Download ${deck.name} as ${format.label}`}
            disabled={!ready}
            onPress={() => void download(format)}
          />
        ))}
      </Row>
      <ErrorText>{error}</ErrorText>
    </>
  );
}

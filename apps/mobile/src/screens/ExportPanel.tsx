import { isVaultError } from "@mtg/core";
import { EXPORT_FORMATS, exportCopies, exportFileName } from "@mtg/export-csv";
import type { ExportFormat } from "@mtg/export-csv";
import type { Location } from "@mtg/protocol";
import { useState } from "react";
import { canSaveFiles, saveTextFile } from "../save-file";
import { useVault } from "../vault-context.tsx";
import { describeLocation } from "./places/describe.ts";
import { Button, ErrorText, Heading, Muted, Panel, Row } from "./places/ui.tsx";

/**
 * Export the whole collection (tracer E1, decisions mtg-i1y.50, .82): every
 * owned copy, as a plain CSV, Moxfield's or ManaBox's collection CSV. Shown
 * only where this platform can save a file (the web for now).
 */
export function ExportPanel() {
  const { vault, catalog, catalogStatus } = useVault();
  const [error, setError] = useState<string | null>(null);
  if (!canSaveFiles) return null;

  const owned = vault.copies();
  const ready = catalogStatus.state === "ready";

  async function download(format: ExportFormat) {
    setError(null);
    try {
      const copies = await exportCopies(owned, catalog, (location: Location) =>
        describeLocation(vault, location),
      );
      saveTextFile(
        exportFileName(format, localDate(new Date())),
        format.mediaType,
        format.write(copies),
      );
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    }
  }

  return (
    <Panel>
      <Heading>Export your collection</Heading>
      {owned.length === 0 ? (
        <Muted>No cards to export yet.</Muted>
      ) : (
        <>
          <Muted>
            {ready
              ? "Every card you own, with where it is, as a file."
              : "Export is ready once the card list has downloaded."}
          </Muted>
          <Row>
            {EXPORT_FORMATS.map((format) => (
              <Button
                key={format.id}
                label={format.label}
                name={`Download ${format.label}`}
                disabled={!ready}
                onPress={() => void download(format)}
              />
            ))}
          </Row>
          <ErrorText>{error}</ErrorText>
        </>
      )}
    </Panel>
  );
}

/** The day on this device's calendar, as YYYY-MM-DD, for the file name. */
function localDate(now: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

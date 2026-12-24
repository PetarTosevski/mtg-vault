import { isVaultError, slotsOf } from "@mtg/core";
import type { DeckState } from "@mtg/core";
import { DeckFormat } from "@mtg/protocol";
import { useState } from "react";
import { useVault } from "../../vault-context.tsx";
import { Button, ErrorText, Muted, Row } from "../places/ui.tsx";
import { FORMAT_NAMES } from "./formats.ts";

/** Changes a deck's format; its counter and signs follow (tracer 8h, mtg-i1y.33, .85). */
export function ChangeFormat({ deck }: { deck: DeckState }) {
  const { run } = useVault();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(format: DeckFormat) {
    setError(null);
    try {
      await run((vault) => vault.changeFormat(deck.id, format));
      setOpen(false);
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    }
  }

  return (
    <>
      <Row>
        <Button
          label="Change format"
          name={`Change the format of ${deck.name}`}
          expanded={open}
          onPress={() => setOpen(!open)}
        />
      </Row>
      {open ? (
        <>
          {slotsOf(deck.format).length > 0 ? (
            <Muted>In a format without its slot, a card moves among the deck's cards.</Muted>
          ) : null}
          <Row>
            {DeckFormat.options.map((format) => (
              <Button
                key={format}
                label={FORMAT_NAMES[format]}
                name={`Change ${deck.name} to ${FORMAT_NAMES[format]}`}
                selected={format === deck.format}
                onPress={() => void change(format)}
              />
            ))}
          </Row>
        </>
      ) : null}
      <ErrorText>{error}</ErrorText>
    </>
  );
}

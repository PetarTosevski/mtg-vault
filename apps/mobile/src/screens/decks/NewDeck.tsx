import { isVaultError } from "@mtg/core";
import { DeckFormat } from "@mtg/protocol";
import type { DeckId } from "@mtg/protocol";
import { useState } from "react";
import { useVault } from "../../vault-context.tsx";
import { Button, ErrorText, Field, Heading, Muted, Panel, Row } from "../places/ui.tsx";
import { FORMAT_NAMES } from "./formats.ts";

/** Create a deck: its format first, then its name (decision mtg-i1y.29). */
export function NewDeck(props: { onCreated: (id: DeckId) => void; onCancel: () => void }) {
  const { run } = useVault();
  const [format, setFormat] = useState<DeckFormat | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function create(chosen: DeckFormat) {
    setError(null);
    try {
      props.onCreated(await run((vault) => vault.createDeck(name.trim(), chosen)));
    } catch (e) {
      // Invalid names (empty, too long) are refused by the event schema.
      if (isVaultError(e)) setError(e.message);
      else setError("Give it a name of up to 80 characters.");
    }
  }

  return (
    <Panel>
      <Heading>New deck</Heading>
      <Muted>Format</Muted>
      <Row>
        {DeckFormat.options.map((option) => (
          <Button
            key={option}
            label={FORMAT_NAMES[option]}
            selected={format === option}
            onPress={() => setFormat(option)}
          />
        ))}
      </Row>
      {format ? <Field label="Deck name" value={name} onChange={setName} /> : null}
      <Row>
        {format ? (
          <Button
            label="Create deck"
            kind="primary"
            disabled={name.trim() === ""}
            onPress={() => void create(format)}
          />
        ) : null}
        <Button label="Cancel" onPress={props.onCancel} />
      </Row>
      <ErrorText>{error}</ErrorText>
    </Panel>
  );
}

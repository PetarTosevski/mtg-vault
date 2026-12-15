import { isVaultError } from "@mtg/core";
import { DeckFormat } from "@mtg/protocol";
import type { DeckId, DeckKind } from "@mtg/protocol";
import { useState } from "react";
import { useVault } from "../../vault-context.tsx";
import { Button, ErrorText, Field, Heading, Muted, Panel, Row } from "../places/ui.tsx";
import { FORMAT_NAMES } from "./formats.ts";

/** The two kinds of deck (decision mtg-i1y.28), as the user picks one. */
const KINDS: readonly { kind: DeckKind; label: string; says: string }[] = [
  { kind: "built", label: "Built", says: "Holds real cards you own." },
  {
    kind: "list",
    label: "List",
    says: "Lists any cards, owned or not; the ones you don't have in it show as missing.",
  },
];

/** Create a deck: its format first, then built or list, then its name (decisions mtg-i1y.29, .82). */
export function NewDeck(props: { onCreated: (id: DeckId) => void; onCancel: () => void }) {
  const { run } = useVault();
  const [format, setFormat] = useState<DeckFormat | null>(null);
  const [kind, setKind] = useState<DeckKind | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function create(chosen: DeckFormat, chosenKind: DeckKind) {
    setError(null);
    try {
      props.onCreated(await run((vault) => vault.createDeck(name.trim(), chosen, chosenKind)));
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
      {format ? (
        <>
          <Muted>Kind</Muted>
          <Row>
            {KINDS.map((option) => (
              <Button
                key={option.kind}
                label={option.label}
                name={`${option.label} deck`}
                selected={kind === option.kind}
                onPress={() => setKind(option.kind)}
              />
            ))}
          </Row>
          {kind ? <Muted>{KINDS.find((option) => option.kind === kind)?.says}</Muted> : null}
        </>
      ) : null}
      {format && kind ? <Field label="Deck name" value={name} onChange={setName} /> : null}
      <Row>
        {format && kind ? (
          <Button
            label="Create deck"
            kind="primary"
            disabled={name.trim() === ""}
            onPress={() => void create(format, kind)}
          />
        ) : null}
        <Button label="Cancel" onPress={props.onCancel} />
      </Row>
      <ErrorText>{error}</ErrorText>
    </Panel>
  );
}

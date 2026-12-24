import { matchRows, readImport } from "@mtg/import-cards";
import type { MatchedRow, Matches, ReadImport } from "@mtg/import-cards";
import type { CardPrinting, DeckId } from "@mtg/protocol";
import { useState } from "react";
import { canPickFiles, pickTextFile } from "../../pick-file";
import { useVault } from "../../vault-context.tsx";
import { Button, Field, Heading, Muted, Panel, Row } from "../places/ui.tsx";
import { CollectionImport } from "./CollectionImport.tsx";
import { DeckImport } from "./DeckImport.tsx";
import { Review } from "./Review.tsx";

/** What was read, before anything is added. */
interface Preview {
  readonly read: ReadImport & { readonly format: string };
  readonly matches: Matches;
}

/**
 * Import a deck or a collection from a file or pasted text (tracer I2,
 * decisions mtg-i1y.46, .48, .86): shows what was read and what is new, and
 * adds nothing until confirmed.
 */
export function ImportPanel(props: { onDeck: (id: DeckId) => void }) {
  const { catalog, catalogStatus } = useVault();
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  /** The user's answers for lines that matched no card, by line. */
  const [fixed, setFixed] = useState<ReadonlyMap<number, CardPrinting>>(new Map());
  const [asDeck, setAsDeck] = useState(true);
  const [done, setDone] = useState<string | null>(null);
  const ready = catalogStatus.state === "ready";

  async function show(source: string) {
    setDone(null);
    setBusy(true);
    try {
      const read = readImport(source);
      setPreview({ read, matches: await matchRows(read.rows, catalog) });
      setFixed(new Map());
      setAsDeck(read.kind === "deck");
    } finally {
      setBusy(false);
    }
  }

  async function pick() {
    const file = await pickTextFile();
    if (file) await show(file.text);
  }

  function finish(said: string) {
    setPreview(null);
    setText("");
    setDone(said);
  }

  if (!preview)
    return (
      <Panel>
        <Heading>Import cards or a deck</Heading>
        <Muted>
          {ready
            ? "A deck list, or a collection CSV from Moxfield or ManaBox. You see what's in it before anything is added."
            : "Import is ready once the card list has downloaded."}
        </Muted>
        <Field label="Paste a list" value={text} onChange={setText} multiline />
        <Row>
          <Button
            label={busy ? "Reading…" : "Read the list"}
            kind="primary"
            disabled={!ready || busy || text.trim() === ""}
            onPress={() => void show(text)}
          />
          {canPickFiles ? (
            <Button label="Choose a file" disabled={!ready || busy} onPress={() => void pick()} />
          ) : null}
        </Row>
        {done ? <Muted>{done}</Muted> : null}
      </Panel>
    );

  const { read, matches } = preview;
  const matched: MatchedRow[] = [
    ...matches.matched,
    ...matches.unmatched.flatMap(({ row }) => {
      const printing = fixed.get(row.line);
      return printing ? [{ row, printing, exact: true }] : [];
    }),
  ];
  const cards = matched.reduce((sum, { row }) => sum + row.count, 0);
  return (
    <Panel>
      <Heading>Import cards or a deck</Heading>
      <Muted>{`${read.format}: ${cards} ${cards === 1 ? "card" : "cards"} found.`}</Muted>
      {read.kind === "deck" ? (
        <Row>
          <Muted>These are</Muted>
          <Button label="A deck" selected={asDeck} onPress={() => setAsDeck(true)} />
          <Button label="Loose cards" selected={!asDeck} onPress={() => setAsDeck(false)} />
        </Row>
      ) : null}
      <Review
        unmatched={matches.unmatched}
        unread={read.unread}
        fixed={fixed}
        onFix={(line, printing) => {
          const next = new Map(fixed);
          if (printing) next.set(line, printing);
          else next.delete(line);
          setFixed(next);
        }}
      />
      {matched.length === 0 ? (
        <Muted>There are no cards to import in it.</Muted>
      ) : asDeck ? (
        <DeckImport
          matched={matched}
          deckName={read.deckName}
          onDone={(id, said) => {
            finish(said);
            props.onDeck(id);
          }}
        />
      ) : (
        <CollectionImport matched={matched} onDone={finish} />
      )}
      <Row>
        <Button
          label="Cancel"
          name="Cancel the import"
          onPress={() => {
            setPreview(null);
          }}
        />
      </Row>
    </Panel>
  );
}

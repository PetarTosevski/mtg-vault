import { isVaultError } from "@mtg/core";
import { deckLinkIn, matchRows, readImport } from "@mtg/import-cards";
import type { MatchedRow, Matches, ReadImport } from "@mtg/import-cards";
import type { CardPrinting, DeckId } from "@mtg/protocol";
import { useState } from "react";
import type { LoadDeck } from "../../load-deck.ts";
import { canPickFiles, pickTextFile } from "../../pick-file";
import { useVault } from "../../vault-context.tsx";
import { Button, ErrorText, Field, Muted, Panel, Row } from "../places/ui.tsx";
import { CollectionImport } from "./CollectionImport.tsx";
import { DeckImport } from "./DeckImport.tsx";
import { Review } from "./Review.tsx";

/** What was read, before anything is added. */
interface Preview {
  readonly read: ReadImport & { readonly format: string };
  readonly matches: Matches;
}

/** Reads a list, or the deck a link leads to; or says why the link can't be loaded. */
async function readSource(source: string, loadDeck: LoadDeck): Promise<Preview["read"] | string> {
  const link = deckLinkIn(source);
  if (!link) return readImport(source);
  switch (link.kind) {
    case "open":
      return { ...link.read(await loadDeck(link.source)), format: `${link.site} deck` };
    case "closed":
      return `Decks can't be loaded from ${link.site} links yet. Copy or export the deck as text there and paste it here.`;
    case "unknown":
      return "That isn't a link to a deck this app can load. Paste the deck as text instead.";
  }
}

/**
 * Import a deck or a collection from a file, pasted text or a deck's link
 * (tracers I2, I3, I4, decisions mtg-i1y.46, .48, .86, .89): shows what was read and what is new, and
 * adds nothing until confirmed.
 */
export function ImportPanel(props: { onDeck: (id: DeckId) => void }) {
  const { catalog, catalogStatus, loadDeck } = useVault();
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  /** The user's answers for lines that matched no card, by line. */
  const [fixed, setFixed] = useState<ReadonlyMap<number, CardPrinting>>(new Map());
  const [asDeck, setAsDeck] = useState(true);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ready = catalogStatus.state === "ready";

  async function show(source: string) {
    setDone(null);
    setError(null);
    setBusy(true);
    try {
      const read = await readSource(source, loadDeck);
      if (typeof read === "string") {
        setError(read);
        return;
      }
      setPreview({ read, matches: await matchRows(read.rows, catalog) });
      setFixed(new Map());
      setAsDeck(read.kind === "deck");
    } catch (e) {
      if (!isVaultError(e)) throw e;
      setError(e.message);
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
        <Muted>
          {ready
            ? "A deck list, a link to a Scryfall or ManaBox deck, or a collection CSV from Moxfield or ManaBox. You see what's in it before anything is added."
            : "Import is ready once the card list has downloaded."}
        </Muted>
        <Field label="Paste a list or a link" value={text} onChange={setText} multiline />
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
        <ErrorText>{error}</ErrorText>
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

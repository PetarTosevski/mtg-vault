import { isVaultError } from "@mtg/core";
import { deckLinkIn, matchRows, preconSource, readImport, readPrecon } from "@mtg/import-cards";
import type { MatchedRow, Matches, Precon, ReadImport } from "@mtg/import-cards";
import type { CardPrinting, DeckId } from "@mtg/protocol";
import { useState } from "react";
import type { LoadDeck } from "../../load-deck.ts";
import { canPickFiles, pickTextFile } from "../../pick-file";
import { useVault } from "../../vault-context.tsx";
import { Button, ErrorText, Field, Muted, Panel, Row } from "../places/ui.tsx";
import { CollectionImport } from "./CollectionImport.tsx";
import { DeckImport } from "./DeckImport.tsx";
import { PreconPicker, notLoaded } from "./PreconPicker.tsx";
import { Review } from "./Review.tsx";

/** What was read, before anything is added. */
interface Preview {
  readonly read: ReadImport & { readonly format: string };
  readonly matches: Matches;
  /** The tokens that come with it and are in the card list, and how many are not. */
  readonly tokens: readonly MatchedRow[];
  readonly tokensUnknown: number;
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
 * (tracers I2 to I5, decisions mtg-i1y.46, .48, .86, .89), or a preconstructed
 * product picked from a list (.116): shows what was read and what is new, and
 * adds nothing until confirmed. With `preconsOnly` it offers just those
 * products, for the screens where a deck or cards are added by hand.
 */
export function ImportPanel(props: { onDeck: (id: DeckId) => void; preconsOnly?: boolean }) {
  const { catalog, catalogStatus, loadDeck } = useVault();
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  /** The user's answers for lines that matched no card, by line. */
  const [fixed, setFixed] = useState<ReadonlyMap<number, CardPrinting>>(new Map());
  const [asDeck, setAsDeck] = useState(true);
  const [picking, setPicking] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ready = catalogStatus.state === "ready";

  const show = (source: string) => showRead(() => readSource(source, loadDeck));
  const showPrecon = (precon: Precon) =>
    showRead(async () => {
      const answer = await loadDeck(preconSource(precon)).catch((e: unknown) => {
        if (!isVaultError(e)) console.error(e);
        throw notLoaded(e);
      });
      return { ...readPrecon(answer, precon), format: precon.type };
    });

  async function showRead(reading: () => Promise<Preview["read"] | string>) {
    setDone(null);
    setError(null);
    setBusy(true);
    try {
      const read = await reading();
      if (typeof read === "string") {
        setError(read);
        return;
      }
      const tokens = await matchRows(read.tokens ?? [], catalog);
      setPreview({
        read,
        matches: await matchRows(read.rows, catalog),
        tokens: tokens.matched,
        tokensUnknown: tokens.unmatched.reduce((sum, { row }) => sum + row.count, 0),
      });
      setFixed(new Map());
      setAsDeck(read.kind === "deck");
      setPicking(false);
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
          {ready && props.preconsOnly
            ? "Bought a deck or another sealed product? Pick it, and its cards come in at once. You see what's in it before anything is added."
            : ready
              ? "A deck list, a Scryfall, ManaBox or Archidekt deck link, or a Moxfield or ManaBox CSV; or pick a preconstructed product. You see what's in it before anything is added."
              : "Import is ready once the card list has downloaded."}
        </Muted>
        {props.preconsOnly ? null : (
          <>
            <Field label="Paste a list or a link" value={text} onChange={setText} multiline />
            <Row>
              <Button
                label={busy ? "Reading…" : "Read the list"}
                kind="primary"
                disabled={!ready || busy || text.trim() === ""}
                onPress={() => void show(text)}
              />
              {canPickFiles ? (
                <Button
                  label="Choose a file"
                  disabled={!ready || busy}
                  onPress={() => void pick()}
                />
              ) : null}
            </Row>
          </>
        )}
        <Row>
          <Button
            label={picking ? "Close the preconstructed products" : "Pick a preconstructed product"}
            expanded={picking}
            disabled={!ready}
            onPress={() => setPicking(!picking)}
          />
        </Row>
        {picking ? <PreconPicker busy={busy} onPick={(precon) => void showPrecon(precon)} /> : null}
        <ErrorText>{error}</ErrorText>
        {done ? <Muted>{done}</Muted> : null}
      </Panel>
    );

  const { read, matches, tokens, tokensUnknown } = preview;
  const tokenCount = tokens.reduce((sum, { row }) => sum + row.count, 0);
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
      {tokenCount > 0 ? (
        <Muted>
          {asDeck
            ? `It comes with ${tokenCount} ${tokenCount === 1 ? "token" : "tokens"}: the deck lists them, and new ones are added with the cards.`
            : `It comes with ${tokenCount} ${tokenCount === 1 ? "token" : "tokens"}, added with the cards.`}
        </Muted>
      ) : null}
      {tokensUnknown > 0 ? (
        <Muted>{`${tokensUnknown} of its tokens ${tokensUnknown === 1 ? "is" : "are"} not in this device's card list and ${tokensUnknown === 1 ? "stays" : "stay"} out.`}</Muted>
      ) : null}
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
          tokens={tokens}
          deckName={read.deckName}
          onDone={(id, said) => {
            finish(said);
            props.onDeck(id);
          }}
        />
      ) : (
        <CollectionImport matched={[...matched, ...tokens]} onDone={finish} />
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

import { isVaultError } from "@mtg/core";
import { newInDeck } from "@mtg/import-cards";
import type { MatchedRow } from "@mtg/import-cards";
import { DeckFormat } from "@mtg/protocol";
import type { DeckId } from "@mtg/protocol";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { stacksOf } from "../../stacks.ts";
import { usePrintings } from "../../use-printings.ts";
import { useVault } from "../../vault-context.tsx";
import { CardRow } from "../decks/CardRow.tsx";
import { FORMAT_NAMES } from "../decks/formats.ts";
import { Tick } from "../decks/Tick.tsx";
import { describeDestination, describeLocation } from "../places/describe.ts";
import { Button, ErrorText, Field, Muted, Row } from "../places/ui.tsx";
import { deckRows, partIn, planDeck } from "./plan-deck.ts";
import type { Answer, DeckRow } from "./plan-deck.ts";

const cards = (count: number) => `${count} ${count === 1 ? "card" : "cards"}`;
const ANSWERS: readonly { answer: Answer; label: string; name: string }[] = [
  { answer: "yes", label: "Yes, all", name: "Yes, all of them are in my vault" },
  { answer: "no", label: "No, they're new", name: "No, they are new cards" },
  { answer: "some", label: "Some of them", name: "Some of them are in my vault" },
];

/** The format the file's sections point to; null when they do not say. */
function formatOf(matched: readonly MatchedRow[]): DeckFormat | null {
  if (matched.some(({ row }) => row.part === "signature")) return "oathbreaker";
  return matched.some(({ row }) => row.part === "commander") ? "commander" : null;
}

/**
 * A deck from a list (tracer I2, decision mtg-i1y.86): its name and format,
 * then whether its cards are in the vault already. A name the user has a deck
 * under adds only what that deck lacks, so the same list can come in again.
 */
export function DeckImport(props: {
  matched: readonly MatchedRow[];
  /** The tokens that come with the deck (a preconstructed one says): linked to it, and added when the cards are new. */
  tokens?: readonly MatchedRow[];
  deckName: string | null;
  onDone: (id: DeckId, said: string) => void;
}) {
  const { matched, onDone } = props;
  const tokens = props.tokens ?? [];
  const { vault, run } = useVault();
  const [name, setName] = useState(props.deckName ?? "");
  const [picked, setPicked] = useState<DeckFormat | null>(formatOf(matched));
  const [another, setAnother] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [notOwned, setNotOwned] = useState<ReadonlySet<number>>(new Set());
  const [bought, setBought] = useState<ReadonlySet<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const copies = vault.copies();
  const printings = usePrintings(copies.map((copy) => copy.printingId));
  if (!printings) return <Muted>Comparing with your vault…</Muted>;

  const wanted = name.trim().toLowerCase();
  const sameName = vault.decks().find((deck) => deck.name.toLowerCase() === wanted);
  const existing = another ? undefined : sameName;
  const format = existing?.format ?? picked;

  const plan = (() => {
    if (wanted === "" || format === null) return null;
    const fitting = matched.filter(({ row }) => partIn(format, row.part) !== null);
    const toAdd = existing
      ? newInDeck(
          fitting,
          existing,
          copies,
          (id) => printings.get(id)?.oracleId,
          ({ row }) => partIn(format, row.part) ?? "main",
        )
      : fitting.map((match) => ({ match, count: match.row.count }));
    const rows = deckRows(
      toAdd,
      format,
      copies,
      (copy) => printings.get(copy.printingId)?.oracleId,
    );
    const leftOut = matched.filter(({ row }) => partIn(format, row.part) === null);
    return { rows, leftOut: leftOut.reduce((sum, { row }) => sum + row.count, 0) };
  })();
  const total = plan?.rows.reduce((sum, row) => sum + row.count, 0) ?? 0;
  const result =
    plan && answer
      ? planDeck(plan.rows, answer, { notOwned, bought }, existing?.deckKind ?? null)
      : null;

  // A new deck of new cards brings its tokens; any other way they may be in the vault already.
  const tokensAreNew = tokens.length > 0 && answer === "no" && !existing;
  const tokenCount = tokens.reduce((sum, { row }) => sum + row.count, 0);

  async function add() {
    if (!result || format === null) return;
    setBusy(true);
    setError(null);
    try {
      const { deckKind, cards: entries } = result;
      const into = existing ? existing.id : { name: name.trim(), format, deckKind };
      const id = await run(async (v) => {
        const deckId = await v.importDeck({ into, cards: entries });
        const linked = new Set(existing?.tokens);
        for (const { printing } of tokens) {
          if (!linked.has(printing.id)) await v.linkToken(deckId, printing.id);
          linked.add(printing.id);
        }
        if (tokensAreNew)
          await v.importCopies(
            tokens.flatMap(({ row, printing }) =>
              Array.from({ length: row.count }, () => ({
                printingId: printing.id,
                attributes: row.attributes,
                details: row.details,
              })),
            ),
            v.destinationFor("import"),
          );
        return deckId;
      });
      onDone(id, `Imported ${cards(entries.length)} into ${name.trim()}.`);
    } catch (e) {
      // A name that is too long is refused by the event schema.
      setError(isVaultError(e) ? e.message : "Give it a name of up to 80 characters.");
      if (!isVaultError(e)) console.error(e);
    } finally {
      setBusy(false);
    }
  }

  const flip = (set: ReadonlySet<number>, line: number) => {
    const next = new Set(set);
    if (!next.delete(line)) next.add(line);
    return next;
  };

  return (
    <>
      <Field label="Name of the imported deck" value={name} onChange={setName} />
      {sameName ? (
        <>
          <Muted>{`You have a deck called ${sameName.name}.`}</Muted>
          <Row>
            <Button
              label="Add what it lacks"
              name={`Add what ${sameName.name} lacks`}
              selected={!another}
              onPress={() => setAnother(false)}
            />
            <Button label="Make another deck" selected={another} onPress={() => setAnother(true)} />
          </Row>
        </>
      ) : null}
      {existing ? null : (
        <Row>
          {DeckFormat.options.map((option) => (
            <Button
              key={option}
              label={FORMAT_NAMES[option]}
              name={`Import as ${FORMAT_NAMES[option]}`}
              selected={option === picked}
              onPress={() => setPicked(option)}
            />
          ))}
        </Row>
      )}
      {plan && plan.leftOut > 0 && format ? (
        <Muted>{`${cards(plan.leftOut)} to maybe add ${plan.leftOut === 1 ? "stays" : "stay"} out: ${FORMAT_NAMES[format]} decks keep no such cards.`}</Muted>
      ) : null}
      {plan && total === 0 ? <Muted>The deck has all of these cards already.</Muted> : null}
      {plan && total > 0 ? (
        <>
          <Muted>
            {`${existing ? `${cards(total)} to add. ` : ""}Are these cards already in your vault?`}
          </Muted>
          <Row>
            {ANSWERS.map((option) => (
              <Button
                key={option.answer}
                label={option.label}
                name={option.name}
                selected={option.answer === answer}
                onPress={() => setAnswer(option.answer)}
              />
            ))}
          </Row>
        </>
      ) : null}
      {plan && answer === "some" ? (
        <>
          <Muted>
            Tick the ones you own, to take those copies into the deck, and the ones you just bought,
            to add them as new.
          </Muted>
          <Row>
            <Button
              label="The rest are all new"
              onPress={() => setBought(new Set(plan.rows.map((row) => row.line)))}
            />
          </Row>
          {plan.rows.map((row) => (
            <Ticks
              key={row.line}
              row={row}
              owns={!notOwned.has(row.line)}
              isNew={bought.has(row.line)}
              onOwns={() => setNotOwned(flip(notOwned, row.line))}
              onNew={() => setBought(flip(bought, row.line))}
            />
          ))}
        </>
      ) : null}
      {result ? <Muted>{outcome(result, existing?.name)}</Muted> : null}
      {result && tokenCount > 0 ? (
        <Muted>
          {tokensAreNew
            ? `Its ${tokenCount === 1 ? "token is" : `${tokenCount} tokens are`} listed on the deck and added to ${describeDestination(vault, vault.destinationFor("import"))}.`
            : `Its tokens are listed on the deck; none is added.`}
        </Muted>
      ) : null}
      <ErrorText>{error}</ErrorText>
      <Row>
        <Button
          label={busy ? "Importing…" : "Import the deck"}
          kind="primary"
          disabled={busy || !result || result.cards.length === 0}
          onPress={() => void add()}
        />
      </Row>
    </>
  );
}

/** What pressing Import does, in words. */
function outcome(plan: ReturnType<typeof planDeck>, into: string | undefined): string {
  const taken = plan.cards.filter(({ copy }) => copy && "take" in copy).length;
  const bought = plan.cards.filter(({ copy }) => copy && "add" in copy).length;
  const parts = [
    into ? `Adds to ${into}.` : `Becomes a ${plan.deckKind === "built" ? "built" : "list"} deck.`,
    taken > 0 ? `${cards(taken)} you own ${taken === 1 ? "moves" : "move"} into it.` : null,
    bought > 0 ? `${cards(bought)} ${bought === 1 ? "is" : "are"} added to your collection.` : null,
    plan.missing === 0
      ? null
      : plan.deckKind === "list"
        ? `${cards(plan.missing)} ${plan.missing === 1 ? "shows" : "show"} as missing: the deck's pull list says where yours are.`
        : `${cards(plan.missing)} ${plan.missing === 1 ? "is" : "are"} left out, because a built deck holds only real cards.`,
  ];
  return parts.filter((part) => part !== null).join(" ");
}

function Ticks(props: {
  row: DeckRow;
  owns: boolean;
  isNew: boolean;
  onOwns: () => void;
  onNew: () => void;
}) {
  const { row, owns, isNew } = props;
  const { vault } = useVault();
  const { name, id } = row.match.printing;
  const taken = owns ? row.owned.length : 0;
  const rest = row.count - taken;
  const from = stacksOf(row.owned)
    .map(({ first, count }) => `${count} in ${describeLocation(vault, first.location)}`)
    .join(", ");
  return (
    <View style={styles.row}>
      <CardRow id={id} name={name} count={row.count} detail={from === "" ? "None loose" : from}>
        <></>
      </CardRow>
      <Row>
        {row.owned.length > 0 ? (
          <Tick
            on={owns}
            name={`I own ${row.owned.length} ${name}`}
            label={`I own ${row.owned.length}`}
            onPress={props.onOwns}
          />
        ) : null}
        {rest > 0 ? (
          <Tick
            on={isNew}
            name={`I just bought ${rest} ${name}`}
            label={`Just bought ${rest}`}
            onPress={props.onNew}
          />
        ) : null}
      </Row>
    </View>
  );
}

const styles = StyleSheet.create({ row: { gap: 2 } });

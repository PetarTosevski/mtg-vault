import { isVaultError } from "@mtg/core";
import { newInCollection } from "@mtg/import-cards";
import type { MatchedRow } from "@mtg/import-cards";
import { useState } from "react";
import { usePrintings } from "../../use-printings.ts";
import { useVault } from "../../vault-context.tsx";
import { CardRow } from "../decks/CardRow.tsx";
import { Tick } from "../decks/Tick.tsx";
import { describeAttributes } from "../places/copy-details.tsx";
import { DestinationPicker } from "../places/DestinationPicker.tsx";
import { describeDestination, destinationName } from "../places/describe.ts";
import { Button, ErrorText, Muted, Row } from "../places/ui.tsx";

/** Rows shown before confirming; the counts cover the rest. */
const MAX_ROWS = 30;
const cards = (count: number) => `${count} ${count === 1 ? "card" : "cards"}`;

/**
 * Loose cards into the destination chosen for imports (tracers I2, F1): by default only those the vault does
 * not have yet (decision mtg-i1y.86), or all of them as new copies (.48).
 */
export function CollectionImport(props: {
  matched: readonly MatchedRow[];
  onDone: (said: string) => void;
}) {
  const { matched, onDone } = props;
  const { vault, run } = useVault();
  const [allNew, setAllNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const to = vault.destinationFor("import");
  const owned = vault.copies();
  const printings = usePrintings(owned.map((copy) => copy.printingId));
  if (!printings) return <Muted>Comparing with your vault…</Muted>;

  const all = matched.map((match) => ({ match, count: match.row.count }));
  const fresh = newInCollection(matched, owned, (id) => printings.get(id)?.oracleId);
  const adding = (allNew ? all : fresh).filter(({ count }) => count > 0);
  const total = adding.reduce((sum, { count }) => sum + count, 0);
  const there = all.reduce((sum, { count }) => sum + count, 0) - total;

  async function add() {
    setBusy(true);
    // Before adding: in a binder, the pocket the first card takes.
    const at = describeDestination(vault, to);
    const where = to.kind === "binder" && total > 1 ? `, the first in ${at}` : ` to ${at}`;
    setError(null);
    try {
      await run((v) =>
        v.importCopies(
          adding.flatMap(({ match: { row, printing }, count }) =>
            Array.from({ length: count }, () => ({
              printingId: printing.id,
              attributes: row.attributes,
              details: row.details,
            })),
          ),
          to,
        ),
      );
      onDone(`Added ${cards(total)}${where}.`);
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Muted>
        {there > 0
          ? `${cards(there)} in it ${there === 1 ? "is" : "are"} in your vault already, so only the rest ${total === 1 ? "is" : "are"} added.`
          : `${cards(total)} ${total === 1 ? "is" : "are"} added as new.`}
      </Muted>
      <Row>
        <Tick
          on={allNew}
          name="Add every card as a new copy"
          label="Add every card as a new copy, also ones I have"
          onPress={() => setAllNew(!allNew)}
        />
      </Row>
      {adding.slice(0, MAX_ROWS).map(({ match: { row, printing }, count }) => (
        <CardRow
          key={row.line}
          id={printing.id}
          name={printing.name}
          count={count}
          detail={`${printing.set.toUpperCase()} #${printing.collectorNumber} · ${describeAttributes(row.attributes)}`}
        >
          <></>
        </CardRow>
      ))}
      {adding.length > MAX_ROWS ? (
        <Muted>{`And ${adding.length - MAX_ROWS} more lines.`}</Muted>
      ) : null}
      <DestinationPicker intake="import" />
      <ErrorText>{error}</ErrorText>
      <Row>
        <Button
          label={busy ? "Adding…" : `Add ${cards(total)} to ${destinationName(vault, to)}`}
          kind="primary"
          disabled={busy || total === 0}
          onPress={() => void add()}
        />
      </Row>
    </>
  );
}

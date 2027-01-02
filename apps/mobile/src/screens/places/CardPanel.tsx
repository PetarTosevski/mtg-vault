import { aboveBulkLine, copyPrice, isVaultError, slotsOf } from "@mtg/core";
import type { CopyState } from "@mtg/core";
import type {
  BinderId,
  BinderPocket,
  BoxId,
  DeckPart,
  Location,
  Money,
  PrintingId,
} from "@mtg/protocol";
import { useState } from "react";
import { useLandGroups } from "../../use-land-group.ts";
import { usePrintings } from "../../use-printings.ts";
import { bulkWarning, usePriceSource } from "../../use-worth.ts";
import { formatMoney } from "../../money.ts";
import { useVault } from "../../vault-context.tsx";
import { sideOf, slotName } from "../decks/formats.ts";
import { describeAttributes, describeDetails } from "./copy-details.tsx";
import { describeLocation } from "./describe.ts";
import { CopyHistory } from "./CopyHistory.tsx";
import { CopyMarks } from "./CopyMarks.tsx";
import { CopyPrices } from "./CopyPrices.tsx";
import { DetailsForm, edition } from "./DetailsForm.tsx";
import { LeavePanel, WAYS_OUT } from "./LeavePanel.tsx";
import type { Removed, WayOut } from "./LeavePanel.tsx";
import { PocketGrid } from "./PocketGrid.tsx";
import { Suggestions } from "./Suggestions.tsx";
import { Button, ErrorText, Heading, Muted, Panel, Row } from "./ui.tsx";

/**
 * One card (decision mtg-i1y.80): move it to a binder pocket (page by page)
 * a box section or a deck, or take it out of the collection. A taken pocket offers a
 * swap (mtg-i1y.70); taking out asks first, then the notice offers Undo.
 * It shows the copy's details, and every one of them can be edited (tracer C1),
 * and on request its history: when it came in and where it has been (tracer H1),
 * and what its printing has cost over time (tracer PH1).
 */
export function CardPanel(props: {
  copy: CopyState;
  nameOf: (id: PrintingId) => string;
  onDone: () => void;
  onRemoved: (removed: Removed) => void;
}) {
  const { nameOf, onDone, onRemoved } = props;
  const { vault, run } = useVault();
  // The copy as it is now: an edit changes it while the panel stays open.
  const copy = vault.copy(props.copy.id) ?? props.copy;
  const binders = vault.binders();
  const boxes = vault.boxes();
  const decks = vault
    .decks()
    .filter((d) => !(copy.location.kind === "deck" && copy.location.deckId === d.id));
  const [binderId, setBinderId] = useState<BinderId | null>(binders[0]?.id ?? null);
  const [boxId, setBoxId] = useState<BoxId | null>(null);
  const [page, setPage] = useState(1);
  const [swap, setSwap] = useState<{ pocket: BinderPocket; with: CopyState } | null>(null);
  const [leaving, setLeaving] = useState<WayOut | null>(null);
  const [editing, setEditing] = useState(false);
  const [history, setHistory] = useState(false);
  const [prices, setPrices] = useState(false);
  const printing = usePrintings([copy.printingId])?.get(copy.printingId);
  const source = usePriceSource();
  const price = printing && copyPrice(printing, source, copy.attributes.finish);
  const worthLine = price ? worthAgainstPaid(price, copy.details.purchasePrice) : null;
  const landGroup = useLandGroups([copy.printingId]).get(copy.printingId);
  const [error, setError] = useState<string | null>(null);
  const name = nameOf(copy.printingId);

  async function attempt(work: () => Promise<void>) {
    setError(null);
    try {
      await run(() => work());
      onDone();
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    }
  }

  function choosePocket(pocket: BinderPocket) {
    const occupant = vault.occupantOf(pocket);
    if (occupant?.id === copy.id) return;
    if (occupant) setSwap({ pocket, with: occupant });
    else void attempt(() => vault.moveCopy(copy.id, pocket));
  }

  if (leaving) {
    return (
      <LeavePanel
        copy={copy}
        name={name}
        way={leaving}
        onBack={() => setLeaving(null)}
        onLeft={(removed) => {
          onRemoved(removed);
          onDone();
        }}
      />
    );
  }

  if (editing) {
    return <DetailsForm copy={copy} name={name} onBack={() => setEditing(false)} />;
  }

  if (swap) {
    const other = nameOf(swap.with.printingId);
    return (
      <Panel>
        <Heading>{`Swap with ${other}?`}</Heading>
        <Muted>
          {`That pocket holds ${other}. Swap them: ${name} goes into the pocket and ${other} goes to ${describeLocation(vault, copy.location)}.`}
        </Muted>
        <Row>
          <Button
            label="Swap"
            kind="primary"
            onPress={() => void attempt(() => vault.swapCopies(copy.id, swap.with.id))}
          />
          <Button label="Choose another pocket" onPress={() => setSwap(null)} />
        </Row>
        <ErrorText>{error}</ErrorText>
      </Panel>
    );
  }

  const moveTo = (to: Location) => void attempt(() => vault.moveCopy(copy.id, to));

  return (
    <Panel>
      <Heading>{name}</Heading>
      <Muted>{`Now: ${describeLocation(vault, copy.location)}`}</Muted>
      <Muted>
        {`${printing ? `${edition(printing)} · ` : ""}${describeAttributes(copy.attributes)}`}
      </Muted>
      {worthLine ? <Muted>{worthLine}</Muted> : null}
      {landGroup ? <Muted>{`Kind of land: ${landGroup}`}</Muted> : null}
      {describeDetails(copy.details).map((line) => (
        <Muted key={line}>{line}</Muted>
      ))}
      <Row>
        <Button
          label="Edit details"
          name={`Edit details of ${name}`}
          onPress={() => setEditing(true)}
        />
        <Button
          label="History"
          name={`History of ${name}`}
          expanded={history}
          selected={history}
          onPress={() => setHistory((shown) => !shown)}
        />
        <Button
          label="Prices"
          name={`Prices of ${name}`}
          expanded={prices}
          selected={prices}
          onPress={() => setPrices((shown) => !shown)}
        />
      </Row>
      {history ? <CopyHistory copy={copy} name={name} /> : null}
      {prices ? <CopyPrices copy={copy} name={name} /> : null}
      <CopyMarks copy={copy} name={name} />
      <Suggestions
        copy={copy}
        name={name}
        moveTo={moveTo}
        onPickSection={(id) => {
          setBoxId(id);
          setBinderId(null);
        }}
      />
      {copy.location.kind === "deck" ? (
        <Row>
          <Button
            label={`Take out, to ${describeLocation(vault, vault.homeOf(copy.id))}`}
            name={`Take ${name} out of its deck, to ${describeLocation(vault, vault.homeOf(copy.id))}`}
            onPress={() => void attempt(async () => void (await vault.takeOut(copy.id)))}
          />
        </Row>
      ) : null}
      <Muted>Move to</Muted>
      {binders.length === 0 && boxes.length === 0 && decks.length === 0 ? (
        <Muted>Create a binder, a box or a deck first.</Muted>
      ) : null}
      <Row>
        {binders.map((b) => (
          <Button
            key={b.id}
            label={b.name}
            selected={binderId === b.id}
            onPress={() => {
              setBinderId(b.id);
              setBoxId(null);
            }}
          />
        ))}
        {boxes.map((b) => (
          <Button
            key={b.id}
            label={b.name}
            selected={boxId === b.id}
            onPress={() => {
              setBoxId(b.id);
              setBinderId(null);
            }}
          />
        ))}
        {decks.map((d) => (
          <Button
            key={d.id}
            label={d.name}
            name={`Into deck ${d.name}`}
            onPress={() => moveTo({ kind: "deck", deckId: d.id, part: "main" })}
          />
        ))}
        {copy.location.kind !== "unfiled" ? (
          <Button label="Unfiled" onPress={() => moveTo({ kind: "unfiled" })} />
        ) : null}
      </Row>
      {binderId ? (
        <>
          <Row>
            <Button
              label="Previous page"
              disabled={page === 1}
              onPress={() => setPage((p) => Math.max(1, p - 1))}
            />
            <Muted>{`Page ${page}`}</Muted>
            <Button label="Next page" onPress={() => setPage((p) => p + 1)} />
          </Row>
          <PocketGrid
            vault={vault}
            binderId={binderId}
            page={page}
            nameOf={nameOf}
            onPocket={choosePocket}
          />
        </>
      ) : null}
      {boxId && price && aboveBulkLine(price) ? <Muted>{bulkWarning(price)}</Muted> : null}
      {boxId ? (
        <Row>
          {(() => {
            const box = boxes.find((b) => b.id === boxId);
            if (!box) return null;
            return box.sections.length === 0 ? (
              <Button
                label={`Into ${box.name}`}
                kind="primary"
                onPress={() => moveTo({ kind: "box", boxId: box.id, sectionId: null })}
              />
            ) : (
              box.sections.map((section) => (
                <Button
                  key={section.id}
                  label={section.name}
                  name={`Into ${box.name}, ${section.name}`}
                  onPress={() => moveTo({ kind: "box", boxId: box.id, sectionId: section.id })}
                />
              ))
            );
          })()}
        </Row>
      ) : null}
      <SlotChoices copy={copy} nameOf={nameOf} attempt={attempt} />
      <SideChoice copy={copy} name={name} moveTo={moveTo} />
      <Muted>Leave the collection</Muted>
      <Row>
        {WAYS_OUT.map((way) => (
          <Button
            key={way.id}
            label={way.label}
            name={way.name(name)}
            onPress={() => setLeaving(way.id)}
          />
        ))}
      </Row>
      <Row>
        <Button label="Close" name={`Close ${name}`} onPress={onDone} />
      </Row>
      <ErrorText>{error}</ErrorText>
    </Panel>
  );
}

/** In a deck: keep the card beside it, in its sideboard or Maybe, or bring it back in (tracer 8e). */
function SideChoice(props: { copy: CopyState; name: string; moveTo: (to: Location) => void }) {
  const { copy, name, moveTo } = props;
  const { vault } = useVault();
  const place = copy.location;
  const deck = place.kind === "deck" ? vault.decks().find((d) => d.id === place.deckId) : undefined;
  if (place.kind !== "deck" || !deck || (place.part !== "main" && place.part !== "side"))
    return null;
  const beside = place.part === "side";
  const label = beside ? "Move to the deck's cards" : `Move to ${sideOf(deck.format).place}`;
  return (
    <Row>
      <Button
        label={label}
        name={`${label}: ${name}`}
        onPress={() => moveTo({ ...place, part: beside ? "main" : "side" })}
      />
    </Row>
  );
}

/**
 * In a deck with slots (tracers 8b, 8h): make this card the commander (or
 * Oathbreaker, or signature spell), replace the one there with it (the two
 * swap), add it as a second commander, or move it back among the deck's cards
 * (built decks only: a list deck lists what is in its slots). Nothing is
 * refused here: the deck's signs say what is not legal (mtg-i1y.31).
 */
function SlotChoices(props: {
  copy: CopyState;
  nameOf: (id: PrintingId) => string;
  attempt: (work: () => Promise<void>) => Promise<void>;
}) {
  const { copy, nameOf, attempt } = props;
  const { vault } = useVault();
  const place = copy.location;
  const deck = place.kind === "deck" ? vault.decks().find((d) => d.id === place.deckId) : undefined;
  // A list deck's commander is a line on its list (tracer 8c), chosen from the deck.
  if (place.kind !== "deck" || !deck || deck.deckKind === "list") return null;
  const name = nameOf(copy.printingId);
  const move = (part: DeckPart) => void attempt(() => vault.moveCopy(copy.id, { ...place, part }));
  if (place.part === "commander" || place.part === "signature") {
    const slot = slotName(deck.format, place.part);
    return (
      <Row>
        <Button
          label="Move to the deck's cards"
          name={`Move ${name} from the ${slot} slot to the deck's cards`}
          onPress={() => move("main")}
        />
      </Row>
    );
  }
  return slotsOf(deck.format).map((part) => {
    const slot = slotName(deck.format, part);
    const there = vault.copiesAt({ ...place, part });
    const [current] = there;
    if (current === undefined)
      return (
        <Row key={part}>
          <Button
            label={`Make ${slot}`}
            name={`Make ${name} the ${slot}`}
            onPress={() => move(part)}
          />
        </Row>
      );
    if (there.length > 1) return null;
    return (
      <Row key={part}>
        <Button
          label={`Replace ${nameOf(current.printingId)}`}
          name={`Make ${name} the ${slot} instead of ${nameOf(current.printingId)}`}
          onPress={() => void attempt(() => vault.swapCopies(copy.id, current.id))}
        />
        {deck.format === "commander" ? (
          <Button
            label="Add as second commander"
            name={`Add ${name} as a second commander`}
            onPress={() => move(part)}
          />
        ) : null}
      </Row>
    );
  });
}

/**
 * "Worth €1.50", and against what was paid when that is in the same currency
 * (tracer V1, mtg-i1y.106): "Worth €1.50 · paid €1.00 · up €0.50".
 */
function worthAgainstPaid(worth: Money, paid: Money | null): string {
  const now = `Worth ${formatMoney(worth)}`;
  if (!paid || paid.currency !== worth.currency) return now;
  const change = worth.amount - paid.amount;
  const moved =
    change === 0
      ? "the same"
      : `${change > 0 ? "up" : "down"} ${formatMoney({ ...worth, amount: Math.abs(change) })}`;
  return `${now} · paid ${formatMoney(paid)} · ${moved}`;
}

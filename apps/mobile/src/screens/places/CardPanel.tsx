import { isVaultError } from "@mtg/core";
import type { CopyState } from "@mtg/core";
import type { BinderId, BinderPocket, BoxId, Location, PrintingId } from "@mtg/protocol";
import { useState } from "react";
import { useVault } from "../../vault-context.tsx";
import { describeLocation } from "./describe.ts";
import { LeavePanel, WAYS_OUT } from "./LeavePanel.tsx";
import type { Removed, WayOut } from "./LeavePanel.tsx";
import { PocketGrid } from "./PocketGrid.tsx";
import { Button, ErrorText, Heading, Muted, Panel, Row } from "./ui.tsx";

/**
 * One card (decision mtg-i1y.80): move it to a binder pocket (page by page)
 * a box section or a deck, or take it out of the collection. A taken pocket offers a
 * swap (mtg-i1y.70); taking out asks first, then the notice offers Undo.
 */
export function CardPanel(props: {
  copy: CopyState;
  nameOf: (id: PrintingId) => string;
  onDone: () => void;
  onRemoved: (removed: Removed) => void;
}) {
  const { copy, nameOf, onDone, onRemoved } = props;
  const { vault, run } = useVault();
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
            onPress={() => moveTo({ kind: "deck", deckId: d.id })}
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

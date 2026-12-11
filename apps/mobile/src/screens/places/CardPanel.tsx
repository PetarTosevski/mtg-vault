import { isVaultError } from "@mtg/core";
import type { CopyState } from "@mtg/core";
import type { BinderId, BinderPocket, BoxId, CopyId, Location, PrintingId } from "@mtg/protocol";
import { useState } from "react";
import { useVault } from "../../vault-context.tsx";
import { describeLocation } from "./describe.ts";
import { PocketGrid } from "./PocketGrid.tsx";
import { Button, ErrorText, Heading, Muted, Panel, Row } from "./ui.tsx";

/** A card that just left the collection, for the notice that offers Undo (mtg-i1y.80). */
export interface Removed {
  copyId: CopyId;
  /** What happened, as the notice says it: "Sol Ring taken out (added by mistake)." */
  text: string;
}

/**
 * One card (decision mtg-i1y.80): move it to a binder pocket (page by page)
 * or a box section, or take it out of the collection. A taken pocket offers a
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
  const [binderId, setBinderId] = useState<BinderId | null>(binders[0]?.id ?? null);
  const [boxId, setBoxId] = useState<BoxId | null>(null);
  const [page, setPage] = useState(1);
  const [swap, setSwap] = useState<{ pocket: BinderPocket; with: CopyState } | null>(null);
  const [confirming, setConfirming] = useState(false);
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

  if (confirming) {
    const takeOut = async () => {
      await vault.removeCopy(copy.id, { kind: "mistake" });
      onRemoved({ copyId: copy.id, text: `${name} taken out (added by mistake).` });
    };
    return (
      <Panel>
        <Heading>{`Take ${name} out?`}</Heading>
        <Muted>
          {`For a card added by mistake: it leaves the collection and never counts as sold or lost.${copy.location.kind === "binder" ? " Its pocket stays empty." : ""}`}
        </Muted>
        <Row>
          <Button
            label="Take out"
            name={`Take out ${name}`}
            kind="danger"
            onPress={() => void attempt(takeOut)}
          />
          <Button label="Back" onPress={() => setConfirming(false)} />
        </Row>
        <ErrorText>{error}</ErrorText>
      </Panel>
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
      {binders.length === 0 && boxes.length === 0 ? (
        <Muted>Create a binder or a box first.</Muted>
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
        <Button
          label="Added by mistake"
          name={`${name} was added by mistake`}
          onPress={() => setConfirming(true)}
        />
      </Row>
      <Row>
        <Button label="Close" name={`Close ${name}`} onPress={onDone} />
      </Row>
      <ErrorText>{error}</ErrorText>
    </Panel>
  );
}

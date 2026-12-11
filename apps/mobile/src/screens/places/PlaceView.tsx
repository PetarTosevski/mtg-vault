import type { CopyState, Vault } from "@mtg/core";
import type { BinderId, BoxId, PrintingId } from "@mtg/protocol";
import { useState } from "react";
import { View } from "react-native";
import { PocketGrid } from "./PocketGrid.tsx";
import { Button, Heading, Muted, Panel, Row } from "./ui.tsx";

/** One binder, a page at a time: the pages you have filled, and one empty page after them. */
export function BinderView(props: {
  vault: Vault;
  binderId: BinderId;
  nameOf: (id: PrintingId) => string;
  onOpen: (copy: CopyState) => void;
  onClose: () => void;
}) {
  const binder = props.vault.binders().find((b) => b.id === props.binderId);
  const lastPage = Math.max(1, props.vault.lastUsedPage(props.binderId) + 1);
  const [page, setPage] = useState(1);
  if (!binder) return null;
  return (
    <Panel>
      <Heading>{binder.name}</Heading>
      <Row>
        <Button
          label="Previous page"
          disabled={page === 1}
          onPress={() => setPage((p) => Math.max(1, p - 1))}
        />
        <Muted>{`Page ${page} of ${lastPage}`}</Muted>
        <Button
          label="Next page"
          disabled={page >= lastPage}
          onPress={() => setPage((p) => Math.min(lastPage, p + 1))}
        />
      </Row>
      <PocketGrid
        vault={props.vault}
        binderId={binder.id}
        page={page}
        nameOf={props.nameOf}
        onPocket={(pocket) => {
          const copy = props.vault.occupantOf(pocket);
          if (copy) props.onOpen(copy);
        }}
      />
      <Muted>Tap a card to move it or take it out.</Muted>
      <Row>
        <Button label="Close" onPress={props.onClose} />
      </Row>
    </Panel>
  );
}

/** One box, section by section in divider order (mtg-i1y.71). */
export function BoxView(props: {
  vault: Vault;
  boxId: BoxId;
  nameOf: (id: PrintingId) => string;
  onOpen: (copy: CopyState) => void;
  onClose: () => void;
}) {
  const box = props.vault.boxes().find((b) => b.id === props.boxId);
  if (!box) return null;
  const parts = box.sections.length === 0 ? [{ id: null, name: "In the box" }] : box.sections;
  return (
    <Panel>
      <Heading>{box.name}</Heading>
      {parts.map((part) => {
        const cards = props.vault.copiesAt({ kind: "box", boxId: box.id, sectionId: part.id });
        return (
          <View key={part.id ?? "box"} style={{ gap: 6 }}>
            <Muted>{`${part.name} · ${cards.length}`}</Muted>
            <Row>
              {cards.map((copy) => (
                <Button
                  key={copy.id}
                  label={props.nameOf(copy.printingId)}
                  name={`Open ${props.nameOf(copy.printingId)} in ${box.name}, ${part.name}`}
                  onPress={() => props.onOpen(copy)}
                />
              ))}
            </Row>
          </View>
        );
      })}
      <Row>
        <Button label="Close" onPress={props.onClose} />
      </Row>
    </Panel>
  );
}

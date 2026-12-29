import { BULK_LINE, aboveBulkLine } from "@mtg/core";
import type { BoxState, CopyState, Vault } from "@mtg/core";
import type { PrintingId } from "@mtg/protocol";
import { View } from "react-native";
import { formatMoney } from "../../money.ts";
import { useLandGroups } from "../../use-land-group.ts";
import { useCopyPrices } from "../../use-worth.ts";
import { describeMarks, marksAfterName } from "./marks.tsx";
import { Button, Muted, Panel, Row } from "./ui.tsx";

/** A lands box without dividers of its own is sectioned by the kinds of land in it (tracer F4). */
export const sectionedByKind = (box: BoxState): boolean =>
  box.sections.length === 0 && box.scheme?.kind === "lands" && box.scheme.lands !== "basic";

/**
 * One box, section by section in divider order (mtg-i1y.71). A box for
 * non-basic lands shows the kinds of land in it as its sections, by name,
 * and only those it holds (decision mtg-i1y.105).
 */
export function BoxView(props: {
  vault: Vault;
  box: BoxState;
  nameOf: (id: PrintingId) => string;
  onOpen: (copy: CopyState) => void;
}) {
  const { box } = props;
  const byKind = sectionedByKind(box);
  const loose = props.vault.copiesAt({ kind: "box", boxId: box.id, sectionId: null });
  const groups = useLandGroups(byKind ? loose.map((copy) => copy.printingId) : []);
  // Cards worth more than the bulk line are flagged where they sit (tracer V2, mtg-i1y.106).
  const prices = useCopyPrices(
    props.vault.copies().filter((c) => c.location.kind === "box" && c.location.boxId === box.id),
  );
  const dearMark = (copy: CopyState) => {
    const price = prices.get(copy.id);
    return price && aboveBulkLine(price) ? [formatMoney(price)] : [];
  };
  const parts: { key: string; name: string; cards: CopyState[] }[] = [];
  if (byKind && loose.length > 0) {
    const kinds = new Map<string, CopyState[]>();
    for (const copy of loose) {
      const kind = groups.get(copy.printingId) ?? "Other cards";
      kinds.set(kind, [...(kinds.get(kind) ?? []), copy]);
    }
    for (const [name, cards] of [...kinds].sort(([a], [b]) => a.localeCompare(b)))
      parts.push({ key: name, name, cards });
  } else if (box.sections.length === 0) {
    parts.push({ key: "box", name: "In the box", cards: loose });
  } else {
    for (const section of box.sections)
      parts.push({
        key: section.id,
        name: section.name,
        cards: props.vault.copiesAt({ kind: "box", boxId: box.id, sectionId: section.id }),
      });
  }
  const dear = parts
    .flatMap((part) => part.cards)
    .filter((copy) => aboveBulkLine(prices.get(copy.id)));
  const line = dear[0] && prices.get(dear[0].id);
  return (
    <Panel>
      {line ? (
        <Muted>
          {`${dear.length} ${dear.length === 1 ? "card here is" : "cards here are"} worth more than ${formatMoney({ ...line, amount: BULK_LINE })}: maybe not for a box. ${dear.length === 1 ? "It shows its" : "They show their"} price.`}
        </Muted>
      ) : null}
      {parts.map((part) => (
        <View key={part.key} style={{ gap: 6 }}>
          <Muted>{`${part.name} · ${part.cards.length}`}</Muted>
          <Row>
            {part.cards.map((copy) => (
              <Button
                key={copy.id}
                label={[
                  props.nameOf(copy.printingId),
                  ...describeMarks(copy),
                  ...dearMark(copy),
                ].join(" · ")}
                name={`Open ${props.nameOf(copy.printingId)} in ${box.name}, ${part.name}${marksAfterName(copy)}${dearMark(
                  copy,
                )
                  .map((price) => `, worth ${price}`)
                  .join("")}`}
                onPress={() => props.onOpen(copy)}
              />
            ))}
          </Row>
        </View>
      ))}
    </Panel>
  );
}

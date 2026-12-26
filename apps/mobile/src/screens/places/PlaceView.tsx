import type { BoxState, CopyState, Vault } from "@mtg/core";
import type { PrintingId } from "@mtg/protocol";
import { View } from "react-native";
import { describeMarks, marksAfterName } from "./marks.tsx";
import { Button, Muted, Panel, Row } from "./ui.tsx";

/** One box, section by section in divider order (mtg-i1y.71). */
export function BoxView(props: {
  vault: Vault;
  box: BoxState;
  nameOf: (id: PrintingId) => string;
  onOpen: (copy: CopyState) => void;
}) {
  const { box } = props;
  const parts = box.sections.length === 0 ? [{ id: null, name: "In the box" }] : box.sections;
  return (
    <Panel>
      {parts.map((part) => {
        const cards = props.vault.copiesAt({ kind: "box", boxId: box.id, sectionId: part.id });
        return (
          <View key={part.id ?? "box"} style={{ gap: 6 }}>
            <Muted>{`${part.name} · ${cards.length}`}</Muted>
            <Row>
              {cards.map((copy) => (
                <Button
                  key={copy.id}
                  label={[props.nameOf(copy.printingId), ...describeMarks(copy)].join(" · ")}
                  name={`Open ${props.nameOf(copy.printingId)} in ${box.name}, ${part.name}${marksAfterName(copy)}`}
                  onPress={() => props.onOpen(copy)}
                />
              ))}
            </Row>
          </View>
        );
      })}
    </Panel>
  );
}

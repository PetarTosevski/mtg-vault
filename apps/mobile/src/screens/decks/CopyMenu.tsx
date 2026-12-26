import type { CopyState } from "@mtg/core";
import type { CardPrinting } from "@mtg/protocol";
import { useState } from "react";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { canHover } from "../../can-hover";
import { stacksOf } from "../../stacks.ts";
import { colors } from "../../theme.ts";
import { useVault } from "../../vault-context.tsx";
import { describeAttributes } from "../places/copy-details.tsx";
import { describeLocation } from "../places/describe.ts";
import { Button, Muted } from "../places/ui.tsx";

/** Where a copy is, saying so when that is a deck: "Unfiled", "deck Azula"; and that it is lent. */
export function useWhere(): (copy: CopyState) => string {
  const { vault } = useVault();
  return ({ location, marks }) => {
    const place = describeLocation(vault, location);
    const lent = marks.lent ? `, lent${marks.lent.to ? ` to ${marks.lent.to}` : ""}` : "";
    return `${location.kind === "deck" ? `deck ${place}` : place}${lent}`;
  };
}

/** Which copy it is: "CMM #410 · Foil · NM · English". */
export function describeCopy(copy: CopyState, printing: CardPrinting | undefined): string {
  const attributes = describeAttributes(copy.attributes);
  return printing
    ? `${printing.set.toUpperCase()} #${printing.collectorNumber} · ${attributes}`
    : attributes;
}

/**
 * A card in a deck whose copy can be changed in place (tracer 8d, decision
 * mtg-i1y.83): pointing at the card shows a "Change" button, as Moxfield does; it
 * always shows on a touch screen and on keyboard focus. It opens the user's
 * other copies of the card. `children` places the button in the card's row.
 */
export function CopyMenu(props: {
  /** What the button changes: "Sol Ring in Goblins". */
  what: string;
  options: readonly CopyState[];
  printingOf: (copy: CopyState) => CardPrinting | undefined;
  onChoose: (copy: CopyState) => void;
  children: (button: ReactNode) => ReactNode;
}) {
  const { what, options } = props;
  const where = useWhere();
  const [pointed, setPointed] = useState(false);
  const [open, setOpen] = useState(false);
  if (options.length === 0) return props.children(null);

  // React Native's types leave out the web's mouse events; phones never fire them.
  const pointing = {
    onMouseEnter: () => setPointed(true),
    onMouseLeave: () => setPointed(false),
    onFocus: () => setPointed(true),
    onBlur: () => setPointed(false),
  };
  const shown = pointed || open || !canHover();
  return (
    <View {...pointing}>
      {props.children(
        // Hidden, not absent: it keeps its room, so the row never shifts under the pointer.
        <View style={shown ? null : styles.hidden}>
          <Button
            label="Change"
            name={`Change the copy of ${what}`}
            expanded={open}
            onPress={() => setOpen(!open)}
          />
        </View>,
      )}
      {open ? (
        <View role="group" aria-label={`Your other copies of ${what}`} style={styles.menu}>
          <Muted>Change copy</Muted>
          {stacksOf(options).map(({ key, first, count }) => {
            const copy = describeCopy(first, props.printingOf(first));
            return (
              <View key={key} style={styles.option}>
                <View style={styles.text}>
                  <Muted>{count > 1 ? `${where(first)} ×${count}` : where(first)}</Muted>
                  <Muted>{copy}</Muted>
                </View>
                <Button
                  label="Use"
                  name={`Use the copy in ${where(first)}, ${copy}, for ${what}`}
                  onPress={() => {
                    setOpen(false);
                    props.onChoose(first);
                  }}
                />
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: { opacity: 0 },
  menu: {
    gap: 6,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.ground,
  },
  option: { flexDirection: "row", alignItems: "center", gap: 10 },
  text: { flex: 1, gap: 2 },
});

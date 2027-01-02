import { VaultError, isVaultError } from "@mtg/core";
import { PRECON_GROUPS, readPreconList, searchPrecons } from "@mtg/import-cards";
import type { Precon, PreconGroup } from "@mtg/import-cards";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useVault } from "../../vault-context.tsx";
import { Button, ErrorText, Field, Muted, Row } from "../places/ui.tsx";

/** Products shown at once; typing narrows the rest down. */
const MAX_SHOWN = 40;
const GROUP_NAMES: Readonly<Record<PreconGroup, string>> = {
  commander: "Commander",
  sixty: "60 cards",
  other: "Other products",
};
const GROUP_HINTS: Readonly<Record<PreconGroup, string>> = {
  commander: "Commander and Brawl decks.",
  sixty: "Challenger, event, theme, duel and planeswalker decks, intro packs and starter kits.",
  other:
    "Jumpstart packs, Secret Lair drops, bundles, box sets and everything else with known cards.",
};

/**
 * Why the products, or one's cards, did not come: too many asked for or signed
 * out say so themselves; anything else is "could not be loaded", since a deck
 * link's own words (a private deck, paste it as text) fit no picked product.
 */
export function notLoaded(error: unknown): VaultError {
  const own = isVaultError(error) && ["DECK_LINK_RATE_LIMITED", "SIGNED_OUT"].includes(error.code);
  return own ? error : new VaultError("PRECONS_NOT_LOADED");
}

/** What a product is, after its name: its kind, set and year. */
const preconDetail = ({ type, set, released }: Precon) =>
  [type, set, released.slice(0, 4)].filter((part) => part !== "").join(" · ");

/**
 * Picks a preconstructed product (decision mtg-i1y.116): first whether it is a
 * Commander deck, a 60-card deck or another product, then one of them by name,
 * newest first.
 */
export function PreconPicker(props: { busy: boolean; onPick: (precon: Precon) => void }) {
  const { loadPrecons } = useVault();
  const [precons, setPrecons] = useState<readonly Precon[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [group, setGroup] = useState<PreconGroup>("commander");
  const [text, setText] = useState("");

  useEffect(() => {
    let live = true;
    loadPrecons()
      .then(readPreconList)
      .then(
        (list) => {
          if (live) setPrecons(list);
        },
        (e: unknown) => {
          if (!isVaultError(e)) console.error(e);
          if (live) setError(notLoaded(e).message);
        },
      );
    return () => {
      live = false;
    };
  }, [loadPrecons]);

  if (error) return <ErrorText>{error}</ErrorText>;
  if (!precons) return <Muted>Loading the preconstructed products…</Muted>;
  const found = searchPrecons(precons, group, text);
  return (
    <>
      <Row>
        {PRECON_GROUPS.map((option) => (
          <Button
            key={option}
            label={GROUP_NAMES[option]}
            name={`Preconstructed: ${GROUP_NAMES[option]}`}
            selected={option === group}
            onPress={() => setGroup(option)}
          />
        ))}
      </Row>
      <Muted>{GROUP_HINTS[group]}</Muted>
      <Field label="Search the preconstructed products" value={text} onChange={setText} />
      <Muted>
        {found.length === 0
          ? "None with that name."
          : found.length > MAX_SHOWN
            ? `${found.length} products, the newest ${MAX_SHOWN} shown. Type a name or a set to narrow them.`
            : `${found.length} ${found.length === 1 ? "product" : "products"}.`}
      </Muted>
      {found.slice(0, MAX_SHOWN).map((precon) => (
        <View key={precon.id} style={styles.product}>
          <Button
            label={precon.name}
            name={`Pick ${precon.name}, ${preconDetail(precon)}`}
            disabled={props.busy}
            onPress={() => props.onPick(precon)}
          />
          <Muted>{preconDetail(precon)}</Muted>
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  product: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
});

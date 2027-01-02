import { isVaultError, legalityInFormat } from "@mtg/core";
import type { CopyState, DeckState, Vault } from "@mtg/core";
import type { DeckPart, PrintingId } from "@mtg/protocol";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { CardImage } from "../../card-image.tsx";
import { colors, fonts } from "../../theme.ts";
import { useCardRules } from "../../use-card-rules.ts";
import { usePrintings } from "../../use-printings.ts";
import { useVault } from "../../vault-context.tsx";
import { describeLocation } from "../places/describe.ts";
import { Button, ErrorText, Muted } from "../places/ui.tsx";
import { FORMAT_NAMES, sideOf } from "./formats.ts";
import { RolePicker, roleName } from "./CardRoles.tsx";
import { kindChips } from "./Strips.tsx";
import type { Inspected, Strip } from "./Strips.tsx";

/**
 * The card being looked at, beside the book on a wide window (tracer G2;
 * canvas "Desktop · Grimoire"): the whole card, what it does in a deck, how
 * many the user owns and where, and the ways to put it in the deck or take it
 * out. Nothing is prevented: a card banned in the deck's format says so.
 */
export function Inspector(props: {
  deck: DeckState;
  inspected: Inspected | null;
  strips: readonly Strip[];
  /** For a list deck: lists the card, owned or not. Without it a copy is moved in. */
  list?: (printingId: PrintingId, part: DeckPart) => void;
}) {
  const { deck, inspected, list } = props;
  const { vault, run } = useVault();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [correcting, setCorrecting] = useState(false);
  const owned = vault.copies();
  const printings = usePrintings([
    ...owned.map((copy) => copy.printingId),
    ...(inspected ? [inspected.printingId] : []),
  ]);
  const rules = useCardRules(inspected ? [inspected.printingId] : []);
  if (!inspected) return <Muted>Pick a card in the book or in the deck to look at it here.</Muted>;

  const { printingId, name } = inspected;
  const facts = rules?.get(printingId);
  const oracleId = printings?.get(printingId)?.oracleId;
  const sameCard = (copy: CopyState) =>
    copy.printingId === printingId ||
    (oracleId !== undefined && printings?.get(copy.printingId)?.oracleId === oracleId);
  const mine = owned.filter(sameCard);
  const here = (copy: CopyState) =>
    copy.location.kind === "deck" && copy.location.deckId === deck.id;
  const [free] = mine.filter((copy) => !here(copy));
  const strip = props.strips.find(
    (one) =>
      one.printingId === printingId || (oracleId !== undefined && one.rules?.oracleId === oracleId),
  );
  const places = new Map<string, number>();
  for (const copy of mine) {
    const place = here(copy) ? "this deck" : describeLocation(vault, copy.location);
    places.set(place, (places.get(place) ?? 0) + 1);
  }
  const standing = facts ? legalityInFormat(deck.format, facts) : undefined;
  const side = sideOf(deck.format);
  const intoOf = (part: "main" | "side") =>
    part === "main" ? deck.name : `the ${side.place} of ${deck.name}`;

  async function attempt(work: (v: Vault) => Promise<unknown>, said: string | null = null) {
    setError(null);
    setDone(null);
    try {
      await run(work);
      setDone(said);
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    }
  }
  const addTo = (part: "main" | "side", label: string) => {
    const into = intoOf(part);
    if (list)
      return (
        <Button
          key={part}
          label={label}
          kind={part === "main" ? "primary" : "plain"}
          name={`List ${name} in ${into}`}
          onPress={() => {
            setDone(null);
            list(printingId, part);
          }}
        />
      );
    if (!free) return null;
    const to = { kind: "deck", deckId: deck.id, part } as const;
    return (
      <Button
        key={part}
        label={label}
        kind={part === "main" ? "primary" : "plain"}
        name={`Add ${name} from ${describeLocation(vault, free.location)} to ${into}`}
        onPress={() => void attempt((v) => v.moveCopy(free.id, to))}
      />
    );
  };
  const chips = kindChips(facts);
  return (
    <View style={styles.inspector}>
      <CardImage id={printingId} width={240} />
      <Text role="heading" aria-level={2} style={styles.name}>
        {name}
      </Text>
      {facts ? <Muted>{facts.typeLine}</Muted> : null}
      {standing === "banned" || standing === "not_legal" ? (
        <Text style={styles.sign}>
          {`▲ Warning: ${standing === "banned" ? "banned" : "not legal"} in ${FORMAT_NAMES[deck.format]}`}
        </Text>
      ) : null}
      <View style={styles.line}>
        <Muted>Role</Muted>
        <Text style={styles.value}>{roleName(deck, facts)}</Text>
      </View>
      {strip && facts ? (
        <Button
          label={correcting ? "Done" : "Change role"}
          name={correcting ? `Done changing the role of ${name}` : `Change the role of ${name}`}
          expanded={correcting}
          onPress={() => setCorrecting(!correcting)}
        />
      ) : null}
      {strip && facts && correcting ? (
        <RolePicker deck={deck} name={name} rules={facts} attempt={attempt} />
      ) : null}
      {chips.length > 0 ? (
        <View style={styles.chips}>
          {chips.map((chip) => (
            <Text key={chip} style={styles.chip}>
              {chip}
            </Text>
          ))}
        </View>
      ) : null}
      <View style={styles.figures}>
        <View style={styles.figure}>
          <Text style={styles.number}>{mine.length}</Text>
          <Muted>you own</Muted>
        </View>
        <View style={styles.figure}>
          <Text style={[styles.number, styles.gold]}>{strip?.count ?? 0}</Text>
          <Muted>in this deck</Muted>
        </View>
      </View>
      {mine.length > 0 ? (
        <View style={styles.figure}>
          <Muted>Where your copies are</Muted>
          <Text style={styles.where}>
            {[...places].map(([place, count]) => `${place} ×${count}`).join(" · ")}
          </Text>
        </View>
      ) : null}
      <ErrorText>{error}</ErrorText>
      <View style={styles.actions}>
        {addTo("main", list ? "List in the deck" : "Add to the deck")}
        {addTo("side", list ? `List in ${side.title}` : `Add to ${side.title}`)}
        {!list && !free ? (
          <>
            <Muted>
              {mine.length > 0 ? "Your copies are in this deck." : "You don't own this card."}
            </Muted>
            {oracleId ? (
              <Button
                label="Add a proxy"
                name={`Add a proxy of ${name} to ${deck.name}`}
                onPress={() =>
                  void attempt(
                    (v) => v.addProxy(deck.id, oracleId, "main"),
                    `A proxy of ${name} is in ${deck.name}.`,
                  )
                }
              />
            ) : null}
            <Button
              label="Add to wishlist"
              name={`Add ${name} to the wishlist, for ${deck.name}`}
              onPress={() =>
                void attempt(
                  (v) => v.addWish({ printingId, decks: [deck.id] }),
                  `${name} is on the wishlist, for ${deck.name}.`,
                )
              }
            />
          </>
        ) : null}
        {strip ? (
          <Button
            label="− Take one out"
            name={strip.remove.name}
            onPress={() => void attempt(strip.remove.work)}
          />
        ) : null}
      </View>
      {done ? (
        <Text role="status" style={styles.done}>
          {done}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  inspector: { gap: 10, alignItems: "flex-start" },
  name: { fontFamily: fonts.display, fontSize: 20, color: colors.text },
  sign: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.accent },
  line: { alignSelf: "stretch", flexDirection: "row", justifyContent: "space-between", gap: 10 },
  value: { fontFamily: fonts.bodySemibold, fontSize: 13, color: colors.text },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: "#2A2213",
    fontFamily: fonts.bodySemibold,
    fontSize: 12,
    color: "#E8C27A",
  },
  figures: { alignSelf: "stretch", flexDirection: "row", gap: 8 },
  figure: {
    flex: 1,
    alignSelf: "stretch",
    gap: 2,
    padding: 10,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  number: { fontFamily: fonts.display, fontSize: 22, color: colors.text },
  gold: { color: colors.accent },
  where: { fontFamily: fonts.body, fontSize: 13, color: "#E8C27A" },
  actions: { alignSelf: "stretch", gap: 8, alignItems: "flex-start" },
  done: { fontFamily: fonts.body, fontSize: 13, color: colors.text },
});

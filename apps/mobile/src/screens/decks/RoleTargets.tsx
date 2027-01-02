import { ROLE_TARGETS } from "@mtg/core";
import type { DeckState, Vault } from "@mtg/core";
import { MAX_ROLE_TARGET } from "@mtg/protocol";
import type { CardRole } from "@mtg/protocol";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "../../theme.ts";
import { Button, ErrorText, Field, Muted, Row } from "../places/ui.tsx";
import { CHOICES, LABELS } from "./CardRoles.tsx";

/** A typed target: null for none of its own, undefined for what is no number a deck can aim for. */
function readTarget(text: string): number | null | undefined {
  const typed = text.trim();
  if (typed === "") return null;
  return /^\d+$/.test(typed) && Number(typed) <= MAX_ROLE_TARGET ? Number(typed) : undefined;
}

/**
 * How many cards of each role a deck aims for (mtg-e3t.73), changed for this
 * deck alone. A role left empty keeps the usual number for a Commander deck,
 * and has no target in another format.
 */
export function RoleTargets(props: {
  deck: DeckState;
  /** How many cards the deck has of each role now. */
  counts: ReadonlyMap<string, number>;
  attempt: (work: (v: Vault) => Promise<void>) => Promise<unknown>;
  onDone: () => void;
}) {
  const { deck, counts } = props;
  const own = (role: CardRole) => deck.roleTargets.find((one) => one.role === role)?.count ?? null;
  const [typed, setTyped] = useState<Partial<Record<CardRole, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const textOf = (role: CardRole) => typed[role] ?? own(role)?.toString() ?? "";

  async function save() {
    const read = CHOICES.map((role) => ({ role, count: readTarget(textOf(role)) }));
    const wrong = read.find((one) => one.count === undefined);
    if (wrong)
      return setError(`${LABELS[wrong.role]}: a whole number from 0 to ${MAX_ROLE_TARGET}.`);
    setError(null);
    await props.attempt(async (v) => {
      for (const { role, count } of read)
        if (count !== undefined) await v.targetRole(deck.id, role, count);
    });
    props.onDone();
  }

  return (
    <View role="group" aria-label={`Targets of ${deck.name}`} style={styles.targets}>
      <Muted>
        {deck.format === "commander"
          ? `For ${deck.name} only. Leave one empty for the usual number.`
          : `For ${deck.name} only. Leave one empty for no target.`}
      </Muted>
      {CHOICES.map((role) => {
        const usual = deck.format === "commander" ? ROLE_TARGETS[role] : null;
        return (
          <View key={role} style={styles.line}>
            <View style={styles.what}>
              <Text style={styles.name}>{LABELS[role]}</Text>
              <Muted>{`${counts.get(role) ?? 0} in the deck`}</Muted>
            </View>
            <View style={styles.number}>
              <Field
                label={`Target for ${LABELS[role]}`}
                placeholder={usual === null ? "None" : `Usual ${usual}`}
                value={textOf(role)}
                onChange={(text) => setTyped({ ...typed, [role]: text })}
                maxLength={2}
                numeric
              />
            </View>
          </View>
        );
      })}
      <ErrorText>{error}</ErrorText>
      <Row>
        <Button
          label="Save"
          kind="primary"
          name={`Save the targets of ${deck.name}`}
          onPress={() => void save()}
        />
        <Button
          label="Clear all"
          name={`Clear the targets of ${deck.name}`}
          onPress={() => setTyped(Object.fromEntries(CHOICES.map((role) => [role, ""])))}
        />
        <Button label="Cancel" name="Cancel changing the targets" onPress={props.onDone} />
      </Row>
    </View>
  );
}

const styles = StyleSheet.create({
  targets: { gap: 8 },
  line: { flexDirection: "row", alignItems: "center", gap: 10 },
  what: { flex: 1, gap: 1 },
  name: { fontFamily: fonts.bodySemibold, fontSize: 13, color: colors.text },
  number: { width: 120 },
});

import type { DeckState } from "@mtg/core";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "../../theme.ts";
import { useVault } from "../../vault-context.tsx";
import { Button, ErrorText, Field, Muted, Row } from "../places/ui.tsx";

/** The protocol's limits, kept by the fields so nothing typed is refused later. */
const MAX_DESCRIPTION = 1000;
const MAX_ROLES = 8;
const MAX_ROLE = 30;

/** Roles as typed, "Big Mana, Burn": trimmed, none empty, none twice whatever its capitals. */
export function readRoles(text: string): string[] {
  const roles: string[] = [];
  for (const typed of text.split(/[,\n]/)) {
    const role = typed.trim();
    if (role && !roles.some((had) => had.toLowerCase() === role.toLowerCase())) roles.push(role);
  }
  return roles;
}

/** A deck's roles as chips. */
export function RoleChips({ roles }: { roles: readonly string[] }) {
  if (roles.length === 0) return null;
  return (
    <View role="list" aria-label="Roles" style={styles.chips}>
      {roles.map((role) => (
        <Text key={role} role="listitem" style={styles.chip}>
          {role}
        </Text>
      ))}
    </View>
  );
}

/**
 * What a deck's owner wrote about it and what it does (decision mtg-i1y.119):
 * both optional, both typed by hand.
 */
export function DeckAbout({ deck }: { deck: DeckState }) {
  const { run } = useVault();
  const [editing, setEditing] = useState(false);
  const [description, setDescription] = useState("");
  const [roles, setRoles] = useState("");
  const [error, setError] = useState<string | null>(null);
  const empty = deck.description === "" && deck.roles.length === 0;

  const open = () => {
    setDescription(deck.description);
    setRoles(deck.roles.join(", "));
    setError(null);
    setEditing(true);
  };
  const save = async () => {
    const read = readRoles(roles);
    if (read.length > MAX_ROLES) return setError(`At most ${MAX_ROLES} roles.`);
    if (read.some((role) => role.length > MAX_ROLE))
      return setError(`A role is at most ${MAX_ROLE} characters.`);
    await run((vault) => vault.describeDeck(deck.id, description, read));
    setEditing(false);
  };

  if (editing)
    return (
      <View role="group" aria-label={`About ${deck.name}`} style={styles.about}>
        <Field
          label="Description"
          placeholder="What the deck is about (optional)"
          value={description}
          onChange={setDescription}
          multiline
          maxLength={MAX_DESCRIPTION}
        />
        <Field
          label="Roles"
          placeholder="What it does, with commas: Big Mana, Burn (optional)"
          value={roles}
          onChange={setRoles}
        />
        <ErrorText>{error}</ErrorText>
        <Row>
          <Button
            label="Save"
            kind="primary"
            name={`Save what ${deck.name} is about`}
            onPress={() => void save()}
          />
          <Button label="Cancel" onPress={() => setEditing(false)} />
        </Row>
      </View>
    );
  return (
    <View role="group" aria-label={`About ${deck.name}`} style={styles.about}>
      {deck.description ? <Text style={styles.description}>{deck.description}</Text> : null}
      <RoleChips roles={deck.roles} />
      {empty ? <Muted>No description or roles yet.</Muted> : null}
      <Row>
        <Button
          label={empty ? "Describe the deck" : "Change"}
          name={empty ? `Describe ${deck.name}` : `Change what ${deck.name} is about`}
          onPress={open}
        />
      </Row>
    </View>
  );
}

const styles = StyleSheet.create({
  about: { gap: 8 },
  description: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.text },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.accent,
    fontFamily: fonts.bodyMedium,
    fontSize: 12,
    color: colors.text,
  },
});

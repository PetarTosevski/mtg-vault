import { DECK_ROLES, roleOf } from "@mtg/core";
import type { DeckRole, DeckState, Vault } from "@mtg/core";
import type { CardRole, CardRules } from "@mtg/protocol";
import { View } from "react-native";
import { Button, Muted, Row } from "../places/ui.tsx";

export const ROLE_NAMES: Readonly<Record<DeckRole, string>> = {
  ramp: "Ramp",
  draw: "Card draw",
  interaction: "Interaction",
  "board-wipe": "Board wipes",
  tutor: "Tutors",
  plan: "Plan: synergy and ways to win",
  land: "Lands",
  unknown: "Not checked yet",
};

/** The roles one card can be given, on short labels. */
export const CHOICES = DECK_ROLES.filter((role): role is CardRole => role !== "unknown");
export const LABELS: Readonly<Record<CardRole, string>> = {
  ramp: "Ramp",
  draw: "Card draw",
  interaction: "Interaction",
  "board-wipe": "Board wipe",
  tutor: "Tutor",
  plan: "Plan",
  land: "Land",
};

/** What a card is in the deck for: "Ramp", "Interaction", and that the user said so. */
export function roleName(deck: DeckState, rules: CardRules | undefined): string {
  const name = ROLE_NAMES[roleOf(rules, deck.cardRoles)];
  return rules && deck.cardRoles.some((one) => one.oracleId === rules.oracleId)
    ? `${name} (your choice)`
    : name;
}

/**
 * Corrects what a card counts as in this deck (decision mtg-i1y.59 point 2):
 * the deck's role counts and its poster follow. Other decks keep their own.
 */
export function RolePicker(props: {
  deck: DeckState;
  name: string;
  rules: CardRules;
  attempt: (work: (v: Vault) => Promise<void>) => Promise<unknown>;
}) {
  const { deck, name, rules, attempt } = props;
  const chosen = deck.cardRoles.find((one) => one.oracleId === rules.oracleId)?.role ?? null;
  const automatic = roleOf(rules);
  const set = (role: CardRole | null) =>
    void attempt((v) => v.setCardRole(deck.id, rules.oracleId, role));
  return (
    <View role="group" aria-label={`Role of ${name} in ${deck.name}`}>
      <Muted>{`Counted in ${deck.name} as:`}</Muted>
      <Row>
        <Button
          label={`Automatic: ${automatic === "unknown" ? "none" : LABELS[automatic]}`}
          name={`Count ${name} by its automatic role`}
          selected={chosen === null}
          onPress={() => set(null)}
        />
        {CHOICES.map((role) => (
          <Button
            key={role}
            label={LABELS[role]}
            name={`Count ${name} as ${LABELS[role]}`}
            selected={chosen === role}
            onPress={() => set(role)}
          />
        ))}
      </Row>
    </View>
  );
}

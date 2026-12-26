import { isVaultError, sameDestination } from "@mtg/core";
import type { Intake, IntakeDestination } from "@mtg/protocol";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useVault } from "../../vault-context.tsx";
import { describeDestination, destinationName } from "./describe.ts";
import { Button, ErrorText, Muted, Row } from "./ui.tsx";

/**
 * Where new cards of one kind of intake go, and the choice to change it
 * (tracer F1, decisions mtg-i1y.36, .88). The choice is remembered, on every
 * device. A binder says which pocket comes next.
 */
export function DestinationPicker({ intake }: { intake: Intake }) {
  const { vault, run } = useVault();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = vault.destinationFor(intake);

  const options: IntakeDestination[] = [
    ...(intake === "trade" ? [{ kind: "from-trade" as const }] : []),
    { kind: "unfiled" },
    ...vault.binders().map(({ id }) => ({ kind: "binder" as const, binderId: id })),
    ...vault.boxes().flatMap(({ id, sections }) =>
      (sections.length === 0 ? [null] : sections.map((section) => section.id)).map((sectionId) => ({
        kind: "box" as const,
        boxId: id,
        sectionId,
      })),
    ),
  ];

  async function choose(to: IntakeDestination) {
    setError(null);
    try {
      await run((v) => v.chooseDestination(intake, to));
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    }
  }

  return (
    <View style={styles.picker}>
      <Row>
        <Muted>{`New cards go to: ${describeDestination(vault, chosen)}`}</Muted>
        <Button
          label={open ? "Done" : "Change"}
          name={open ? "Done choosing where new cards go" : "Change where new cards go"}
          expanded={open}
          onPress={() => setOpen((shown) => !shown)}
        />
      </Row>
      {open ? (
        <>
          <Row>
            {options.map((to) => {
              const name = destinationName(vault, to);
              return (
                <Button
                  key={JSON.stringify(to)}
                  label={name}
                  name={`New cards go to ${name}`}
                  selected={sameDestination(to, chosen)}
                  onPress={() => void choose(to)}
                />
              );
            })}
          </Row>
          {chosen.kind === "binder" ? (
            <Muted>Each card goes after the last filled pocket. Gaps stay empty.</Muted>
          ) : null}
        </>
      ) : null}
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const styles = StyleSheet.create({ picker: { gap: 6 } });

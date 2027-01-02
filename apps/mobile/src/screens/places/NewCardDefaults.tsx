import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSession } from "../../shell/session.tsx";
import { AttributeChoices, describeAttributes } from "./copy-details.tsx";
import { Button, Muted, Row } from "./ui.tsx";

/** What new cards are added as, by search and by scanning, and the choices to change it for this session. */
export function NewCardDefaults() {
  const { newCopy, setNewCopy } = useSession();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.defaults}>
      <Row>
        <Muted>{`New cards: ${describeAttributes(newCopy)}`}</Muted>
        <Button
          label={open ? "Done" : "Change"}
          name={open ? "Done choosing what new cards are" : "Change what new cards are"}
          selected={open}
          onPress={() => setOpen((shown) => !shown)}
        />
      </Row>
      {open ? (
        <AttributeChoices
          value={newCopy}
          onChange={setNewCopy}
          name={(_, label) => `New cards: ${label}`}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ defaults: { gap: 6 } });

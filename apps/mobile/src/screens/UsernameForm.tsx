import { isVaultError } from "@mtg/core";
import { Username } from "@mtg/protocol";
import { useState } from "react";
import { Button, ErrorText, Field, Muted, Row } from "./places/ui.tsx";

const RULE = "3 to 20 letters, digits and underscores.";

/**
 * Chooses or changes the account's username (decision mtg-i1y.120): the name
 * shown beside the decks it makes public. What cannot be a username is said
 * where it is typed; a name someone else has is said by the server.
 */
export function UsernameForm(props: {
  current: string | null;
  /** Throws VaultError USERNAME_INVALID or USERNAME_TAKEN. */
  onSave: (username: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(props.current ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const typed = name.trim();
    if (!Username.safeParse(typed).success) return setError(`A username is ${RULE}`);
    setBusy(true);
    setError(null);
    try {
      await props.onSave(typed);
    } catch (failed) {
      // Expected failures carry their own words (rule 5); anything else is not the user's to fix.
      setError(
        isVaultError(failed) ? failed.message : "The username could not be saved. Try again.",
      );
      if (!isVaultError(failed)) console.error(failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Field
        label="Username"
        placeholder="Username"
        value={name}
        onChange={setName}
        maxLength={20}
      />
      <Muted>{`${RULE} It is shown beside the decks you make public.`}</Muted>
      <ErrorText>{error}</ErrorText>
      <Row>
        <Button
          label={busy ? "Saving…" : "Save username"}
          kind="primary"
          disabled={busy}
          onPress={() => void save()}
        />
        {props.onCancel ? <Button label="Cancel" onPress={props.onCancel} /> : null}
      </Row>
    </>
  );
}

import { COLOUR_SECTIONS, isVaultError } from "@mtg/core";
import { useState } from "react";
import { useVault } from "../../vault-context.tsx";
import { Button, ErrorText, Field, Heading, Muted, Panel, Row } from "./ui.tsx";

type Sections = "colours" | "none" | "own";

/** Create a binder (3×3 pockets per page, no page limit) or a bulk box with its sections. */
export function NewPlace({ onDone }: { onDone: () => void }) {
  const { run } = useVault();
  const [kind, setKind] = useState<"binder" | "box">("binder");
  const [name, setName] = useState("");
  const [sections, setSections] = useState<Sections>("colours");
  const [own, setOwn] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setError(null);
    try {
      if (kind === "binder") await run((v) => v.createBinder(name.trim()));
      else {
        const names =
          sections === "colours"
            ? [...COLOUR_SECTIONS]
            : sections === "none"
              ? []
              : own
                  .split(",")
                  .map((s) => s.trim())
                  .filter((s) => s !== "");
        await run((v) => v.createBox(name.trim(), names));
      }
      onDone();
    } catch (e) {
      // Invalid names (empty, too long) are refused by the event schema.
      if (isVaultError(e)) setError(e.message);
      else setError("Give it a name of up to 80 characters.");
    }
  }

  return (
    <Panel>
      <Heading>{kind === "binder" ? "New binder" : "New box"}</Heading>
      <Row>
        <Button label="Binder" selected={kind === "binder"} onPress={() => setKind("binder")} />
        <Button label="Box" selected={kind === "box"} onPress={() => setKind("box")} />
      </Row>
      <Field
        label="Name"
        value={name}
        onChange={setName}
        placeholder={kind === "binder" ? "Rares" : "Bulk"}
      />
      {kind === "binder" ? (
        <Muted>3×3 pockets per page, as many pages as you fill.</Muted>
      ) : (
        <>
          <Muted>Sections (dividers):</Muted>
          <Row>
            <Button
              label="By colour"
              selected={sections === "colours"}
              onPress={() => setSections("colours")}
            />
            <Button
              label="My own"
              selected={sections === "own"}
              onPress={() => setSections("own")}
            />
            <Button
              label="None"
              selected={sections === "none"}
              onPress={() => setSections("none")}
            />
          </Row>
          {sections === "colours" ? <Muted>{COLOUR_SECTIONS.join(", ")}</Muted> : null}
          {sections === "own" ? (
            <Field
              label="Section names"
              value={own}
              onChange={setOwn}
              placeholder="Lands, Tokens, Removal"
            />
          ) : null}
        </>
      )}
      <Row>
        <Button
          label="Create"
          kind="primary"
          disabled={name.trim() === ""}
          onPress={() => void create()}
        />
        <Button label="Cancel" onPress={onDone} />
      </Row>
      <ErrorText>{error}</ErrorText>
    </Panel>
  );
}

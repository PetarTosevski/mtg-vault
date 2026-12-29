import { COLOUR_SECTIONS, isVaultError, schemeFromName } from "@mtg/core";
import type { PlaceScheme } from "@mtg/protocol";
import { useState } from "react";
import { useVault } from "../../vault-context.tsx";
import { SchemeChoice } from "./SchemeChoice.tsx";
import { Button, ErrorText, Field, Muted, Panel, Row } from "./ui.tsx";

type Sections = "colours" | "none" | "own";

/** Create a binder (3×3 pockets per page, no page limit) or a bulk box with its sections. */
export function NewPlace(props: {
  first: "binder" | "box";
  onCreated: (made: { kind: "binder" | "box"; id: string }) => void;
  onCancel: () => void;
}) {
  const { run } = useVault();
  const [kind, setKind] = useState(props.first);
  const [name, setName] = useState("");
  const [sections, setSections] = useState<Sections>("colours");
  const [own, setOwn] = useState("");
  const [error, setError] = useState<string | null>(null);
  /** The scheme the user chose; until they choose, the name proposes one (mtg-i1y.54). */
  const [chosen, setChosen] = useState<{ scheme: PlaceScheme | null } | null>(null);
  const scheme = chosen ? chosen.scheme : schemeFromName(name);

  /** A box for non-basic lands is sectioned by the kinds of land in it (mtg-i1y.105). */
  const byKind = kind === "box" && scheme?.kind === "lands" && scheme.lands !== "basic";

  async function create() {
    setError(null);
    try {
      if (kind === "binder") {
        const id = await run((v) => v.createBinder(name.trim(), scheme));
        props.onCreated({ kind, id });
      } else {
        const names = byKind
          ? []
          : sections === "colours"
            ? [...COLOUR_SECTIONS]
            : sections === "none"
              ? []
              : own
                  .split(",")
                  .map((s) => s.trim())
                  .filter((s) => s !== "");
        const id = await run((v) => v.createBox(name.trim(), names, scheme));
        props.onCreated({ kind, id });
      }
    } catch (e) {
      // Invalid names (empty, too long) are refused by the event schema.
      if (isVaultError(e)) setError(e.message);
      else setError("Give it a name of up to 80 characters.");
    }
  }

  return (
    <Panel>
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
        <>
          <Muted>3×3 pockets per page, as many pages as you fill.</Muted>
        </>
      ) : byKind ? (
        <Muted>Its sections are the kinds of land in it: shock lands, fetch lands and so on.</Muted>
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
      <Muted>
        {chosen || !scheme
          ? "What is it for? Tick the colours, the rarity or the lands it holds."
          : "What is it for? Proposed from its name; change it if it is wrong."}
      </Muted>
      <SchemeChoice value={scheme} onChange={(next) => setChosen({ scheme: next })} />
      <Row>
        <Button
          label="Create"
          kind="primary"
          disabled={name.trim() === ""}
          onPress={() => void create()}
        />
        <Button label="Cancel" onPress={props.onCancel} />
      </Row>
      <ErrorText>{error}</ErrorText>
    </Panel>
  );
}

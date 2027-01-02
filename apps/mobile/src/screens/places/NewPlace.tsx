import { COLOUR_SECTIONS, isVaultError, planFill, schemeCards, schemeFromName } from "@mtg/core";
import type { PlaceScheme } from "@mtg/protocol";
import { useState } from "react";
import { useSession } from "../../shell/session.tsx";
import { useVault } from "../../vault-context.tsx";
import { describeStaying, fill, useWaiting } from "./fill.tsx";
import type { Fillable } from "./fill.tsx";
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
  const { setRemoved } = useSession();
  const waiting = useWaiting();
  const [creating, setCreating] = useState(false);
  const [kind, setKind] = useState(props.first);
  const [name, setName] = useState("");
  const [chosenSections, setSections] = useState<Sections | null>(null);
  const [own, setOwn] = useState("");
  const [error, setError] = useState<string | null>(null);
  /** The scheme the user chose; until they choose, the name proposes one (mtg-i1y.54). */
  const [chosen, setChosen] = useState<{ scheme: PlaceScheme | null } | null>(null);
  const scheme = chosen ? chosen.scheme : schemeFromName(name);

  /** Lands and tokens have no section by colour (mtg-i1y.103), so their box starts without any. */
  const sections =
    chosenSections ?? (scheme?.kind === "lands" || scheme?.kind === "tokens" ? "none" : "colours");

  /** A box for non-basic lands is sectioned by the kinds of land in it (mtg-i1y.105). */
  const byKind = kind === "box" && scheme?.kind === "lands" && scheme.lands !== "basic";

  const sectionNames =
    kind === "binder" || byKind || sections === "none"
      ? []
      : sections === "colours"
        ? [...COLOUR_SECTIONS]
        : own
            .split(",")
            .map((s) => s.trim())
            .filter((s) => s !== "");
  /** The waiting cards it could take at once (tracer B1). */
  const plan =
    scheme && waiting
      ? planFill(waiting, { kind, scheme, sections: sectionNames.map((one) => ({ name: one })) })
      : null;
  const fits = plan && plan.moving.length > 0 ? plan : null;
  const stayed =
    waiting && plan && [...plan.staying.keys()].some((why) => fits || why !== "unknown")
      ? describeStaying(plan, waiting)
      : null;

  async function create(filling: boolean) {
    setError(null);
    setCreating(true);
    try {
      const { id, done } = await run(async (v) => {
        const made =
          kind === "binder"
            ? await v.createBinder(name.trim(), scheme)
            : await v.createBox(name.trim(), sectionNames, scheme);
        const binder = v.binders().find((one) => one.id === made);
        const box = v.boxes().find((one) => one.id === made);
        const place: Fillable | null = binder
          ? { kind: "binder", place: binder }
          : box
            ? { kind: "box", place: box }
            : null;
        const moved = filling && waiting && place ? await fill(v, place, waiting) : null;
        return { id: made, done: moved };
      });
      if (done) setRemoved(done);
      props.onCreated({ kind, id });
    } catch (e) {
      setCreating(false);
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
      {stayed ? <Muted>{stayed}</Muted> : null}
      <Row>
        <Button
          label="Create"
          kind="primary"
          disabled={creating || name.trim() === ""}
          onPress={() => void create(false)}
        />
        {scheme && fits ? (
          <Button
            label={`Create and move ${schemeCards(scheme, fits.moving.length)} here`}
            kind="primary"
            disabled={creating || name.trim() === ""}
            onPress={() => void create(true)}
          />
        ) : null}
        <Button label="Cancel" onPress={props.onCancel} />
      </Row>
      <ErrorText>{error}</ErrorText>
    </Panel>
  );
}

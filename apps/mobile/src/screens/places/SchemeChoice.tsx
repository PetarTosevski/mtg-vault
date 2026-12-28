import { schemeName } from "@mtg/core";
import type { BinderScheme } from "@mtg/protocol";
import { Button, Muted, Row } from "./ui.tsx";

const COLOURS = [
  ["W", "White"],
  ["U", "Blue"],
  ["B", "Black"],
  ["R", "Red"],
  ["G", "Green"],
] as const;

/**
 * What a binder is for (tracer F1, decision mtg-i1y.54): none, the colours
 * ticked (one for a colour's binder, two or more for cards of exactly those),
 * colourless, or multicolour.
 */
export function SchemeChoice(props: {
  value: BinderScheme | null;
  onChange: (scheme: BinderScheme | null) => void;
}) {
  const { value, onChange } = props;
  const identity = value?.kind === "colours" ? value.identity : null;
  const ticked = (letter: string) => identity?.includes(letter) ?? false;

  function toggle(letter: string) {
    const next = COLOURS.map(([one]) => one)
      .filter((one) => (one === letter ? !ticked(one) : ticked(one)))
      .join("");
    // The last colour unticked leaves no scheme; "Colourless" is its own choice.
    onChange(next === "" ? null : { kind: "colours", identity: next });
  }

  return (
    <>
      <Row>
        <Button
          label="None"
          name="Scheme: none"
          selected={value === null}
          onPress={() => onChange(null)}
        />
        {COLOURS.map(([letter, label]) => (
          <Button
            key={letter}
            label={label}
            name={`Scheme: ${label}`}
            selected={ticked(letter)}
            onPress={() => toggle(letter)}
          />
        ))}
        <Button
          label="Colourless"
          name="Scheme: Colourless"
          selected={identity === ""}
          onPress={() => onChange({ kind: "colours", identity: "" })}
        />
        <Button
          label="Multicolour"
          name="Scheme: Multicolour"
          selected={value?.kind === "multicolour"}
          onPress={() => onChange({ kind: "multicolour" })}
        />
      </Row>
      <Muted>{describeScheme(value)}</Muted>
    </>
  );
}

/** "Scheme: Blue and red (Izzet)", or that the binder has none. */
export function describeScheme(scheme: BinderScheme | null): string {
  return scheme ? `Scheme: ${schemeName(scheme)}` : "No scheme";
}

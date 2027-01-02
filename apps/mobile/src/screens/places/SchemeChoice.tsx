import { COLOUR_COMBINATIONS, coloursInWords, schemeName } from "@mtg/core";
import type { PlaceScheme, SchemeRarity } from "@mtg/protocol";
import { useState } from "react";
import { View } from "react-native";
import { Button, Muted, Row } from "./ui.tsx";

const COLOURS = [
  ["W", "White"],
  ["U", "Blue"],
  ["B", "Black"],
  ["R", "Red"],
  ["G", "Green"],
] as const;

const RARITIES = [
  ["common", "Commons"],
  ["uncommon", "Uncommons"],
  ["rare", "Rares and mythics"],
] as const;

const LANDS = [
  ["basic", "Basic lands"],
  ["nonbasic", "Non-basic lands"],
  ["all", "All lands"],
] as const;

/** The combinations by how many colours they have: 26 at once would fill a phone's screen. */
const SIZES = [
  { most: 2, label: "Two colours" },
  { most: 3, label: "Three colours" },
  { most: 5, label: "Four or five" },
] as const;

const sizeOf = (identity: string) => SIZES.find(({ most }) => identity.length <= most)?.most;

/** The colours a scheme names: an identity, "multicolour", or null for any colour. */
type Colours = string | null;

const coloursOf = (scheme: PlaceScheme | null): Colours =>
  scheme?.kind === "colours"
    ? scheme.identity
    : scheme?.kind === "multicolour"
      ? "multicolour"
      : null;

const rarityOf = (scheme: PlaceScheme | null): SchemeRarity | undefined =>
  scheme && "rarity" in scheme ? scheme.rarity : undefined;

/** The scheme for these colours and this rarity; none when it names neither. */
function schemeOf(colours: Colours, rarity: SchemeRarity | undefined): PlaceScheme | null {
  const named = rarity ? { rarity } : {};
  if (colours === null) return rarity ? { kind: "rarity", rarity } : null;
  return colours === "multicolour"
    ? { kind: "multicolour", ...named }
    : { kind: "colours", identity: colours, ...named };
}

/**
 * What a binder or a box is for (tracers F1 and F2, decisions mtg-i1y.54,
 * .103): none; the colours ticked (one for a colour's place, two or more for
 * cards of exactly those), colourless or multicolour, of one rarity or any;
 * one rarity of any colour; under Multicolour, every combination or one of
 * them (mtg-i1y.125), the same as ticking its colours; lands; foils of any card (tracer F3); or tokens (tracer F5).
 */
export function SchemeChoice(props: {
  value: PlaceScheme | null;
  onChange: (scheme: PlaceScheme | null) => void;
}) {
  const { value, onChange } = props;
  const colours = coloursOf(value);
  const rarity = rarityOf(value);
  const identity = value?.kind === "colours" ? value.identity : null;
  const ticked = (letter: string) => identity?.includes(letter) ?? false;

  const combined = value?.kind === "multicolour" || (identity !== null && identity.length >= 2);

  /** Which combinations are listed: those the user asked for, else the chosen one's. */
  const [asked, setAsked] = useState<number | null>(null);
  const listed = asked ?? (combined && identity !== null ? sizeOf(identity) : undefined);

  function toggle(letter: string) {
    const next = COLOURS.map(([one]) => one)
      .filter((one) => (one === letter ? !ticked(one) : ticked(one)))
      .join("");
    // The last colour unticked names no colour; "Colourless" is its own choice.
    onChange(schemeOf(next === "" ? null : next, rarity));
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
          onPress={() => onChange(schemeOf("", rarity))}
        />
        <Button
          label="Multicolour"
          name="Scheme: Multicolour"
          selected={combined}
          onPress={() => onChange(schemeOf("multicolour", rarity))}
        />
      </Row>
      {combined ? (
        <View role="group" aria-label="Which colours together">
          <Row>
            <Button
              label="All"
              name="Combination: all"
              selected={value?.kind === "multicolour"}
              onPress={() => {
                setAsked(null);
                onChange(schemeOf("multicolour", rarity));
              }}
            />
            {SIZES.map(({ most, label }) => (
              <Button
                key={most}
                label={label}
                name={`Combinations: ${label.toLowerCase()}`}
                expanded={listed === most}
                onPress={() => setAsked(most)}
              />
            ))}
            {COLOUR_COMBINATIONS.filter(({ identity: one }) => sizeOf(one) === listed).map(
              ({ identity: one, name }) => (
                <Button
                  key={one}
                  label={`${name} ${one}`}
                  name={`Combination: ${name}, ${coloursInWords(one)}`}
                  selected={identity === one}
                  onPress={() => onChange(schemeOf(one, rarity))}
                />
              ),
            )}
          </Row>
        </View>
      ) : null}
      <Row>
        <Button
          label="Any rarity"
          name="Rarity: any"
          selected={rarity === undefined && (value === null || colours !== null)}
          onPress={() => onChange(schemeOf(colours, undefined))}
        />
        {RARITIES.map(([one, label]) => (
          <Button
            key={one}
            label={label}
            name={`Rarity: ${label}`}
            selected={rarity === one}
            onPress={() => onChange(schemeOf(colours, one))}
          />
        ))}
      </Row>
      <Row>
        {LANDS.map(([lands, label]) => (
          <Button
            key={lands}
            label={label}
            name={`Scheme: ${label}`}
            selected={value?.kind === "lands" && value.lands === lands}
            onPress={() => onChange({ kind: "lands", lands })}
          />
        ))}
        <Button
          label="Foils"
          name="Scheme: Foils"
          selected={value?.kind === "foils"}
          onPress={() => onChange({ kind: "foils" })}
        />
        <Button
          label="Tokens"
          name="Scheme: Tokens"
          selected={value?.kind === "tokens"}
          onPress={() => onChange({ kind: "tokens" })}
        />
      </Row>
      <Muted>{describeScheme(value)}</Muted>
    </>
  );
}

/** "Scheme: Blue and red (Izzet)", or that the place has none. */
export function describeScheme(scheme: PlaceScheme | null): string {
  return scheme ? `Scheme: ${schemeName(scheme)}` : "No scheme";
}

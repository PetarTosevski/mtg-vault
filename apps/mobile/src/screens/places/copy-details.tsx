// How a copy's attributes and details are shown and chosen (tracer C1, rule C6:
// stored as codes, named here at the edge).
import type { CopyState } from "@mtg/core";
import type { Condition, CopyAttributes, Finish, GradingCompany, Language } from "@mtg/protocol";
import { formatMoney } from "../../money.ts";
import { Button, Muted, Row } from "./ui.tsx";

const FINISHES: readonly (readonly [Finish, string])[] = [
  ["nonfoil", "Non-foil"],
  ["foil", "Foil"],
  ["etched", "Etched"],
];

const CONDITIONS: readonly Condition[] = ["NM", "LP", "MP", "HP", "DMG"];

/** The languages offered, by Scryfall code: those cards are printed in today. */
const LANGUAGES: readonly (readonly [Language, string])[] = [
  ["en", "English"],
  ["es", "Spanish"],
  ["fr", "French"],
  ["de", "German"],
  ["it", "Italian"],
  ["pt", "Portuguese"],
  ["ja", "Japanese"],
  ["ko", "Korean"],
  ["ru", "Russian"],
  ["zhs", "Simplified Chinese"],
  ["zht", "Traditional Chinese"],
];

export const GRADERS: readonly (readonly [GradingCompany, string])[] = [
  ["PSA", "PSA"],
  ["BGS", "BGS"],
  ["CGC", "CGC"],
  ["other", "Other"],
];

/** "Non-foil", "Foil": a finish in words. */
export const finishName = (finish: Finish) =>
  FINISHES.find(([code]) => code === finish)?.[1] ?? finish;
/** A language Scryfall knows but the list does not offer shows as its code. */
const languageName = (language: Language) =>
  LANGUAGES.find(([code]) => code === language)?.[1] ?? language;
const graderName = (company: GradingCompany) =>
  GRADERS.find(([code]) => code === company)?.[1] ?? company;

/** "Foil · LP · Japanese". */
export function describeAttributes(attributes: CopyAttributes): string {
  const { finish, condition, language } = attributes;
  return `${finishName(finish)} · ${condition} · ${languageName(language)}`;
}

/** Lines for what is recorded beyond the attributes: purchase, flags and grading, note. */
export function describeDetails(details: CopyState["details"]): string[] {
  const lines: string[] = [];
  const { purchasePrice, purchaseDate } = details;
  if (purchasePrice || purchaseDate) {
    const price = purchasePrice ? ` for ${formatMoney(purchasePrice)}` : "";
    const date = purchaseDate ? ` on ${purchaseDate}` : "";
    lines.push(`Bought${price}${date}`);
  }
  const marks = [
    details.signed ? "Signed" : null,
    details.altered ? "Altered" : null,
    details.misprint ? "Misprint" : null,
    details.grading
      ? `Graded ${graderName(details.grading.company)} ${details.grading.grade}`
      : null,
  ].filter((mark) => mark !== null);
  if (marks.length > 0) lines.push(marks.join(" · "));
  if (details.note) lines.push(`Note: ${details.note}`);
  return lines;
}

/**
 * Finish, condition and language as rows of buttons, the chosen one
 * selected. `name` gives each button its accessible name, so two sets of
 * choices on one screen stay apart ("New cards: Foil", "Finish: Foil").
 */
export function AttributeChoices(props: {
  value: CopyAttributes;
  onChange: (value: CopyAttributes) => void;
  name: (group: "Finish" | "Condition" | "Language", label: string) => string;
}) {
  const { value, onChange, name } = props;
  // A copy in a language the list does not offer keeps it as a choice.
  const languages = LANGUAGES.some(([code]) => code === value.language)
    ? LANGUAGES
    : [...LANGUAGES, [value.language, value.language] as const];
  return (
    <>
      <Muted>Finish</Muted>
      <Row>
        {FINISHES.map(([finish, label]) => (
          <Button
            key={finish}
            label={label}
            name={name("Finish", label)}
            selected={value.finish === finish}
            onPress={() => onChange({ ...value, finish })}
          />
        ))}
      </Row>
      <Muted>Condition</Muted>
      <Row>
        {CONDITIONS.map((condition) => (
          <Button
            key={condition}
            label={condition}
            name={name("Condition", condition)}
            selected={value.condition === condition}
            onPress={() => onChange({ ...value, condition })}
          />
        ))}
      </Row>
      <Muted>Language</Muted>
      <Row>
        {languages.map(([language, label]) => (
          <Button
            key={language}
            label={label}
            name={name("Language", label)}
            selected={value.language === language}
            onPress={() => onChange({ ...value, language })}
          />
        ))}
      </Row>
    </>
  );
}

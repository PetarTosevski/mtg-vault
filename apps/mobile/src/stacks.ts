import type { CopyState } from "@mtg/core";

/** Copies that are alike (printing, attributes, details and marks, tracers C1, C2) in the same place, shown as one row: "×4". */
export interface Stack {
  readonly key: string;
  /** Any of them will do; the first stands for the rest. */
  readonly first: CopyState;
  readonly count: number;
  readonly copies: readonly CopyState[];
}

/** `apart` keeps copies apart that are alike but differ in something else (their deck signs). */
export function stacksOf(
  copies: readonly CopyState[],
  apart: (copy: CopyState) => string = () => "",
): Stack[] {
  const stacks = new Map<string, Stack>();
  for (const copy of copies) {
    const { finish, condition, language } = copy.attributes;
    const key = JSON.stringify([
      copy.printingId,
      finish,
      condition,
      language,
      copy.details,
      copy.marks,
      Object.entries(copy.location).sort(),
      apart(copy),
    ]);
    const alike = [...(stacks.get(key)?.copies ?? []), copy];
    stacks.set(key, { key, first: alike[0] ?? copy, count: alike.length, copies: alike });
  }
  return [...stacks.values()];
}

import { COLOUR_GROUPS } from "@mtg/core";
import { useLocalSearchParams } from "expo-router";
import { ScreenHeader } from "../../shell/ScreenHeader.tsx";
import { AllCards } from "./AllCards.tsx";

/** All cards on a screen of their own, for phones; `?colour=U` starts with one colour. */
export function CardsScreen() {
  const { colour } = useLocalSearchParams<{ colour?: string }>();
  const first = COLOUR_GROUPS.find((group) => group === colour);
  return (
    <>
      <ScreenHeader title="All cards" back={{ href: "/", name: "Back to the vault" }} />
      <AllCards key={first ?? "all"} {...(first ? { first } : {})} />
    </>
  );
}

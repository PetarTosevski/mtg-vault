import { landGroup, landKindName } from "@mtg/core";
import type { PrintingId } from "@mtg/protocol";
import { useCardRules } from "./use-card-rules.ts";
import { useCardTexts, usePrintings } from "./use-printings.ts";

/** The group of a basic land in a lands box. */
const BASIC_LANDS = "Basic lands";

/**
 * How a lands box groups each printing (tracer F4, decision mtg-i1y.105):
 * "Shock lands", "Fetch lands", "Basic lands". A printing missing from the
 * map is no land, or its facts are not on this device yet.
 */
export function useLandGroups(ids: readonly PrintingId[]): ReadonlyMap<PrintingId, string> {
  const printings = usePrintings(ids);
  const rules = useCardRules(ids);
  const texts = useCardTexts(ids);
  const groups = new Map<PrintingId, string>();
  for (const id of ids) {
    const name = printings?.get(id)?.name;
    const typeLine = rules?.get(id)?.typeLine;
    const text = texts?.get(id)?.text;
    if (name === undefined || typeLine === undefined || text === undefined) continue;
    const group = landGroup({ name, typeLine, text });
    if (group) groups.set(id, group === "basic" ? BASIC_LANDS : landKindName(group));
  }
  return groups;
}

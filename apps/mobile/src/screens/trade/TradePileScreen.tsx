import { ScreenHeader } from "../../shell/ScreenHeader.tsx";
import { useSession } from "../../shell/session.tsx";
import { stacksOf } from "../../stacks.ts";
import { usePrintings } from "../../use-printings.ts";
import { useVault } from "../../vault-context.tsx";
import { CardRow } from "../decks/CardRow.tsx";
import { describeCopy } from "../decks/CopyMenu.tsx";
import { describeLocation } from "../places/describe.ts";
import { Marks } from "../places/marks.tsx";
import { Button, Muted } from "../places/ui.tsx";

/**
 * Every card for trade and where it is (tracer C2, decision mtg-i1y.59): the
 * ones marked so, and all in a trade binder. A list, not a place: they stay
 * where they are.
 */
export function TradePileScreen() {
  const { vault } = useVault();
  const { nameOf, setOpened } = useSession();
  const pile = vault.tradePile();
  const printings = usePrintings(pile.map((copy) => copy.printingId));
  const stacks = stacksOf(pile).sort((a, b) =>
    nameOf(a.first.printingId).localeCompare(nameOf(b.first.printingId)),
  );
  return (
    <>
      <ScreenHeader
        title="Trade pile"
        detail={`${pile.length} ${pile.length === 1 ? "card" : "cards"}`}
        back={{ href: "/", name: "Back to the vault" }}
      />
      {stacks.length === 0 ? (
        <Muted>
          Nothing yet. Open a card and mark it for trade, or make a binder a trade binder.
        </Muted>
      ) : null}
      {stacks.map(({ key, first, count }) => {
        const name = nameOf(first.printingId);
        const place = describeLocation(vault, first.location);
        return (
          <CardRow key={key} id={first.printingId} name={name} count={count} detail={place}>
            <Muted>{describeCopy(first, printings?.get(first.printingId))}</Muted>
            <Marks copy={first} />
            <Button
              label="Open"
              name={`Open ${name} in ${place}`}
              onPress={() => setOpened(first)}
            />
          </CardRow>
        );
      })}
    </>
  );
}

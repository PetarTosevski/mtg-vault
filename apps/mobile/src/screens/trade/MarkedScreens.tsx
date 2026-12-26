import type { CopyState } from "@mtg/core";
import { Fragment } from "react";
import { ScreenHeader } from "../../shell/ScreenHeader.tsx";
import { useSession } from "../../shell/session.tsx";
import { stacksOf } from "../../stacks.ts";
import { usePrintings } from "../../use-printings.ts";
import { useVault } from "../../vault-context.tsx";
import { CardRow } from "../decks/CardRow.tsx";
import { describeCopy } from "../decks/CopyMenu.tsx";
import { describeLocation } from "../places/describe.ts";
import { Marks } from "../places/marks.tsx";
import { Button, Heading, Muted } from "../places/ui.tsx";

/**
 * Every card for trade and where it is (tracer C2, decision mtg-i1y.59): the
 * ones marked so, and all in a trade binder.
 */
export function TradePileScreen() {
  return (
    <Marked
      title="Trade pile"
      copies={useVault().vault.tradePile()}
      empty="Nothing yet. Open a card and mark it for trade, or make a binder a trade binder."
    />
  );
}

/** Every card lent to someone, by who has it (tracer C2b). */
export function LentScreen() {
  return (
    <Marked
      title="Lent"
      copies={useVault().vault.lentOut()}
      empty="Nothing is lent out. Open a card to lend it to someone."
      groupOf={({ marks }) => marks.lent?.to ?? "Someone"}
    />
  );
}

/** Every card for sale, with its asking price and where it is listed (tracer C2b). */
export function ForSaleScreen() {
  return (
    <Marked
      title="For sale"
      copies={useVault().vault.forSale()}
      empty="Nothing is for sale. Open a card to put it up for sale."
    />
  );
}

/** Cards with a mark, by name. A list, not a place: they stay where they are. */
function Marked(props: {
  title: string;
  copies: readonly CopyState[];
  empty: string;
  /** Puts the cards under headings, in alphabetical order. */
  groupOf?: (copy: CopyState) => string;
}) {
  const { vault } = useVault();
  const { nameOf, setOpened } = useSession();
  const { copies: pile, groupOf } = props;
  const printings = usePrintings(pile.map((copy) => copy.printingId));
  const stacks = stacksOf(pile).sort((a, b) =>
    nameOf(a.first.printingId).localeCompare(nameOf(b.first.printingId)),
  );
  const groups = groupOf
    ? [...new Set(pile.map(groupOf))].sort((a, b) => a.localeCompare(b))
    : [""];
  return (
    <>
      <ScreenHeader
        title={props.title}
        detail={`${pile.length} ${pile.length === 1 ? "card" : "cards"}`}
        back={{ href: "/", name: "Back to the vault" }}
      />
      {pile.length === 0 ? <Muted>{props.empty}</Muted> : null}
      {groups.map((group) => (
        <Fragment key={group}>
          {groupOf ? <Heading>{group}</Heading> : null}
          {stacks
            .filter(({ first }) => !groupOf || groupOf(first) === group)
            .map(({ key, first, count }) => {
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
        </Fragment>
      ))}
    </>
  );
}

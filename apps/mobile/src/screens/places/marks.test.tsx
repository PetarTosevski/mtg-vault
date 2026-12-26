import { describe, expect, it } from "@jest/globals";
import type { Vault } from "@mtg/core";
import { fixturePrintings } from "@mtg/core/fakes";
import { screen, userEvent } from "@testing-library/react-native";
import { go, renderApp } from "../../testing/render-app.tsx";

const attributes = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const press = async (user: ReturnType<typeof userEvent.setup>, name: string) =>
  user.press(await screen.findByRole("button", { name }));
const oneSolRing = async (vault: Vault) => {
  await vault.addCopy({ printingId: fixturePrintings[0]!.id, attributes });
};

describe("lent, for sale, for trade (tracer C2)", () => {
  it("lends a card to someone and takes it back", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({ seed: oneSolRing });
    await press(user, "Open Sol Ring in Unfiled");
    await press(user, "Lend Sol Ring");
    await user.type(screen.getByLabelText("Lent to (optional)"), " Marko ");
    await press(user, "Record as lent");
    // In the panel, and as a badge in Unfiled behind it.
    expect(await screen.findAllByText("Lent to Marko")).toHaveLength(2);
    await press(user, "Sol Ring was returned");
    expect(await screen.findByRole("button", { name: "Lend Sol Ring" })).toBeOnTheScreen();
    expect(screen.queryByText("Lent to Marko")).toBeNull();
    expect((await store.readAll()).at(-1)).toMatchObject({ changes: { lent: null } });
  });

  it("lists a card for sale, refusing a price that is none, and sells it from the asking price", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({ seed: oneSolRing });
    await press(user, "Open Sol Ring in Unfiled");
    await press(user, "Put Sol Ring up for sale");
    await user.type(screen.getByLabelText("Asking price in euros (optional)"), "lots");
    await press(user, "Save the listing");
    expect(await screen.findByRole("alert")).toBeOnTheScreen();
    await user.clear(screen.getByLabelText("Asking price in euros (optional)"));
    await user.type(screen.getByLabelText("Asking price in euros (optional)"), "2,5");
    await user.type(screen.getByLabelText("Where it is for sale (optional)"), "Cardmarket");
    await press(user, "Save the listing");
    expect(await screen.findAllByText("For sale for €2.50, Cardmarket")).toHaveLength(2);
    await press(user, "Sold Sol Ring");
    await press(user, "Record sale of Sol Ring");
    expect(await screen.findByText("Sol Ring sold for €2.50.")).toBeOnTheScreen();
    expect((await store.readAll()).at(-1)).toMatchObject({
      removal: { kind: "sold", price: { amount: 250, currency: "EUR" } },
    });
  });

  it("shows marked cards and a trade binder's cards in the trade pile", async () => {
    const user = userEvent.setup();
    await renderApp({
      seed: async (vault) => {
        await oneSolRing(vault);
        const binderId = await vault.createBinder("Trades");
        await vault.addCopy({
          printingId: fixturePrintings[1]!.id,
          attributes,
          to: { kind: "binder", binderId },
        });
      },
    });
    await go(user, "Trade pile");
    expect(await screen.findByText(/^Nothing yet\./)).toBeOnTheScreen();
    await go(user, "Add cards");
    await press(user, "Open Sol Ring in Unfiled");
    await press(user, "Sol Ring is for trade");
    expect(
      await screen.findByRole("button", { name: "Sol Ring is not for trade" }),
    ).toBeOnTheScreen();
    await go(user, "Open binder Trades");
    await user.press(await screen.findByRole("checkbox", { name: "Trade binder" }));
    await go(user, "Trade pile");
    expect(await screen.findByText("2 cards")).toBeOnTheScreen();
    await press(user, "Open Lightning Bolt in Trades, page 1, row 1, column 1");
    expect(await screen.findByText("For trade: it is in a trade binder.")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Lightning Bolt is for trade" })).toBeNull();
  });

  it("lists lent cards by who has them, and cards for sale (tracer C2b)", async () => {
    const user = userEvent.setup();
    await renderApp({
      seed: async (vault) => {
        const [sol, bolt, counterspell] = fixturePrintings;
        const lend = async (printing: typeof sol, to: string | null) => {
          const copy = await vault.addCopy({ printingId: printing!.id, attributes });
          await vault.markCopy(copy, { lent: { to } });
        };
        await lend(sol, "Marko");
        await lend(bolt, "Ana");
        const listed = await vault.addCopy({ printingId: counterspell!.id, attributes });
        await vault.markCopy(listed, { forSale: { price: null, where: "Cardmarket" } });
      },
    });
    await go(user, "Lent");
    const people = await screen.findAllByRole("heading", { name: /^(Ana|Marko)$/ });
    expect(people[0]).toHaveTextContent("Ana");
    expect(people[1]).toHaveTextContent("Marko");
    expect(screen.queryByRole("button", { name: "Open Counterspell in Unfiled" })).toBeNull();
    await press(user, "Open Sol Ring in Unfiled");
    await press(user, "Sol Ring was returned");
    expect(await screen.findByText("1 card")).toBeOnTheScreen();
    await go(user, "For sale");
    expect(await screen.findByText("For sale, Cardmarket")).toBeOnTheScreen();
    await press(user, "Open Counterspell in Unfiled");
    await press(user, "Counterspell is no longer for sale");
    expect(await screen.findByText(/^Nothing is for sale\./)).toBeOnTheScreen();
  });
});

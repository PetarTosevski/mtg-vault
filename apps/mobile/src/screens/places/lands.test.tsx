import { describe, expect, it } from "@jest/globals";
import { FixtureCatalog, fixturePrintings } from "@mtg/core/fakes";
import { CardPrinting } from "@mtg/protocol";
import { screen, userEvent, waitFor, within } from "@testing-library/react-native";
import { renderApp, testDeps } from "../../testing/render-app.tsx";

/** Two made-up lands: one near a shock land, one near a fetch land (rule S4). */
const land = (n: number, name: string) =>
  CardPrinting.parse({
    id: `00000000-0000-4000-8000-00000000a00${n}`,
    oracleId: `00000000-0000-4000-8000-00000000b00${n}`,
    name,
    set: "tst",
    collectorNumber: String(n),
    rarity: "rare",
    releasedAt: "2026-01-01",
  });
const fountain = land(1, "Test Fountain");
const strand = land(2, "Test Strand");
const goblin = land(3, "Test Goblin");
const deps = () => ({
  ...testDeps(),
  catalog: new FixtureCatalog([...fixturePrintings, fountain, strand, goblin], "fixture", {
    [goblin.oracleId]: { typeLine: "Token Creature — Goblin", text: "" },
    [fountain.oracleId]: {
      typeLine: "Land — Plains Island",
      text: "As this land enters, you may pay 2 life. If you don't, it enters tapped.",
    },
    [strand.oracleId]: {
      typeLine: "Land",
      text: "{T}, Pay 1 life, Sacrifice this land: Search your library for a Plains or Island card, put it onto the battlefield, then shuffle.",
    },
  }),
});
const attributes = { finish: "nonfoil", condition: "NM", language: "en" } as const;

describe("a box for non-basic lands (tracer F4)", () => {
  it("is created without dividers, and its sections are the kinds of land in it", async () => {
    const user = userEvent.setup();
    await renderApp({
      at: "/new/place",
      deps: deps(),
      seed: async (vault) => {
        await vault.addCopy({ printingId: fountain.id, attributes });
        await vault.addCopy({ printingId: strand.id, attributes });
        await vault.addCopy({ printingId: fixturePrintings[0]!.id, attributes });
      },
    });
    await user.press(await screen.findByRole("button", { name: "Box" }));
    await user.type(screen.getByLabelText("Name"), "Non-basic lands");
    expect(screen.getByText("Scheme: Non-basic lands")).toBeOnTheScreen();
    expect(screen.getByText(/Its sections are the kinds of land in it/)).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "By colour" })).toBeNull();
    await user.press(screen.getByRole("button", { name: "Create" }));

    // On its panel the land says its kind, and the suggestion names the section it goes to.
    await user.press(await screen.findByRole("link", { name: "Vault" }));
    await user.press(await screen.findByRole("button", { name: "Open Test Fountain in Unfiled" }));
    expect(await screen.findByText("Kind of land: Shock lands")).toBeOnTheScreen();
    await user.press(
      await screen.findByRole("button", {
        name: "Move Test Fountain to Non-basic lands, Shock lands, for Non-basic lands",
      }),
    );
    await user.press(await screen.findByRole("button", { name: "Open Test Strand in Unfiled" }));
    await user.press(
      await screen.findByRole("button", {
        name: "Move Test Strand to Non-basic lands, Fetch lands, for Non-basic lands",
      }),
    );
    // A card that is no land gets no kind and is not offered the lands box.
    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    expect(await screen.findByText("Move to")).toBeOnTheScreen();
    expect(screen.queryByText(/Kind of land/)).toBeNull();
    expect(screen.queryByText("Suggested")).toBeNull();
    await user.press(screen.getByRole("button", { name: "Close Sol Ring" }));

    await user.press(await screen.findByRole("link", { name: "Open box Non-basic lands" }));
    expect(await screen.findByText("Fetch lands · 1")).toBeOnTheScreen();
    expect(screen.getByText("Shock lands · 1")).toBeOnTheScreen();
    // Only the kinds it holds are shown.
    expect(screen.queryByText(/Pain lands/)).toBeNull();
    expect(
      screen.getByRole("button", { name: "Open Test Fountain in Non-basic lands, Shock lands" }),
    ).toBeOnTheScreen();
  });
});

describe("tokens (tracer F5)", () => {
  it("are offered only a tokens box, and stay out of the collection's figures", async () => {
    const user = userEvent.setup();
    await renderApp({
      at: "/",
      deps: deps(),
      seed: async (vault) => {
        await vault.createBox("Tokens", [], { kind: "tokens" });
        await vault.createBox("Commons", [], { kind: "rarity", rarity: "common" });
        await vault.addCopy({ printingId: goblin.id, attributes });
        await vault.addCopy({ printingId: fixturePrintings[0]!.id, attributes });
      },
    });
    // One card and one token: the figures count the card, and name the token apart.
    const figures = await screen.findByLabelText("Your collection in figures");
    await waitFor(() => expect(within(figures).getByText("tokens")).toBeOnTheScreen());
    expect(within(figures).getAllByText("1").length).toBeGreaterThanOrEqual(3);
    expect(within(figures).queryByText("2")).toBeNull();

    await user.press(await screen.findByRole("button", { name: "Open Test Goblin in Unfiled" }));
    expect(
      await screen.findByRole("button", { name: "Move Test Goblin to Tokens, for Tokens" }),
    ).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /to Commons/ })).toBeNull();
  });
});
